/**
 * Host-side workspace file operations for mindmap.
 *
 * The browser calls this through Connection's authenticated exact Fetch route.
 * Only the owner reaches the handler; paths are resolved on the Host. Creating
 * uses exclusive file creation, and overwrites use a temporary file plus rename
 * so an existing map is never replaced by a half-written one.
 */

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  MINDMAP_FILE_EXT, MINDMAP_FILE_ROUTE, MINDMAP_SUBDIR,
} from './fileProtocol.js';
import { pickNativeFile } from './native-picker.js';

// Leave headroom over the largest readable file for the JSON request envelope.
const DEFAULT_MAX_REQUEST_BYTES = 20 * 1024 * 1024;
const DEFAULT_MAX_FILE_BYTES = 16 * 1024 * 1024;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

class FileRouteError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'FileRouteError';
    this.status = status;
    this.code = code;
  }
}

function failure(status, code, message) {
  return new FileRouteError(status, code, message);
}

function json(status, value) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function absoluteDirectory(value) {
  if (typeof value !== 'string' || !value.trim() || !path.isAbsolute(value.trim())) return null;
  return path.resolve(value.trim());
}

function resolveInputPath(input, workspaceDir) {
  if (typeof input !== 'string' || !input.trim()) {
    throw failure(400, 'path-required', 'A file path is required.');
  }
  const value = input.trim();
  if (path.isAbsolute(value)) return path.resolve(value);
  const root = absoluteDirectory(workspaceDir);
  if (root === null) {
    throw failure(400, 'absolute-path-required', 'Relative paths need an absolute workspace directory.');
  }
  return path.resolve(root, value);
}

/** Sanitize a map title into a readable filename slug while keeping Unicode letters. */
export function slugifyTitle(title) {
  const source = String(title ?? '').normalize('NFKC').trim();
  let slug = source
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\-\s]+|[.\-\s]+$/g, '')
    .slice(0, 64);
  if (!slug) slug = 'untitled-map';
  const firstSegment = slug.split('.', 1)[0];
  if (WINDOWS_RESERVED.test(firstSegment)) slug = `${firstSegment}-map${slug.slice(firstSegment.length)}`;
  return slug;
}

/** Whether a parsed JSON document is one of our maps, raw or wrapped. */
export function isMindmapDocument(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value.map && typeof value.map === 'object' ? value.map : value;
  return !!candidate && typeof candidate === 'object' && !Array.isArray(candidate)
    && typeof candidate.rootId === 'string' && candidate.nodes && typeof candidate.nodes === 'object';
}

async function readLimited(filePath, maxBytes) {
  const info = await fs.lstat(filePath);
  if (info.isSymbolicLink()) throw failure(422, 'symlink-unsupported', 'Symbolic links are not supported for map files.');
  if (!info.isFile()) throw failure(422, 'not-a-file', 'That path is not a regular file.');
  if (info.size > maxBytes) throw failure(413, 'file-too-large', 'The map file is too large.');
  return { text: await fs.readFile(filePath, 'utf8'), mtimeMs: info.mtimeMs, size: info.size };
}

async function atomicWrite(filePath, text) {
  const suffix = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  const temp = `${filePath}.${suffix}.tmp`;
  try {
    await fs.writeFile(temp, text, 'utf8');
    try {
      await fs.rename(temp, filePath);
    } catch (error) {
      if (!(process.platform === 'win32' && ['EPERM', 'EEXIST', 'EACCES'].includes(error?.code))) throw error;
      // Windows can refuse a replace-rename while another process has the
      // destination open. Keep the original under a backup name until the new
      // file is safely installed, and restore it if that fails.
      const backup = `${filePath}.${suffix}.bak`;
      await fs.rename(filePath, backup);
      try {
        await fs.rename(temp, filePath);
      } catch (replaceError) {
        try {
          await fs.rename(backup, filePath);
        } catch {
          // Leave the backup in place rather than deleting the only older copy.
        }
        throw replaceError;
      }
      await fs.rm(backup, { force: true }).catch(() => {});
    }
  } finally {
    await fs.rm(temp, { force: true }).catch(() => {});
  }
}

function contentText(map) {
  if (!isMindmapDocument(map)) throw failure(422, 'invalid-map', 'The request does not contain a valid mind map.');
  const { file: _file, view: _view, ...content } = map;
  return `${JSON.stringify(content, null, 2)}\n`;
}

function errorMessage(error) {
  if (error instanceof FileRouteError) return error.message;
  if (error && typeof error === 'object' && 'code' in error) {
    if (error.code === 'ENOENT') return 'File or directory not found.';
    if (error.code === 'EACCES' || error.code === 'EPERM') return 'Permission denied by the file system.';
    if (error.code === 'ENOSPC') return 'The disk is full.';
    if (error.code === 'EISDIR') return 'That path is a directory.';
  }
  return error instanceof Error ? error.message : String(error);
}

function statusForError(error) {
  if (error instanceof FileRouteError) return error.status;
  if (error?.code === 'ENOENT') return 404;
  if (error?.code === 'EACCES' || error?.code === 'EPERM') return 403;
  if (error?.code === 'EISDIR' || error?.code === 'ENOTDIR') return 422;
  if (error?.code === 'ENOSPC') return 507;
  return 500;
}

function codeForError(error) {
  if (error instanceof FileRouteError) return error.code;
  if (error?.code === 'ENOENT') return 'not-found';
  if (error?.code === 'EACCES' || error?.code === 'EPERM') return 'permission-denied';
  if (error?.code === 'ENOSPC') return 'disk-full';
  if (error?.code === 'EISDIR' || error?.code === 'ENOTDIR') return 'not-a-file';
  return 'file-error';
}

/**
 * Build the route handler. A write re-reads the target and accepts only an
 * existing single-map file, so replacing a library or another JSON document
 * with a map is refused even after the path was read for import.
 */
export function createMindmapFileHandler(options = {}) {
  const maxRequestBytes = options.maxRequestBytes ?? DEFAULT_MAX_REQUEST_BYTES;
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  const pickFile = options.pickFile ?? pickNativeFile;
  // A retried create for the same map (for example after a lost response)
  // returns the file already made for it instead of creating a second copy.
  const createdByMapId = new Map();

  async function readFile(input, workspaceDir) {
    const filePath = resolveInputPath(input, workspaceDir);
    const file = await readLimited(filePath, maxFileBytes);
    let parsed;
    try {
      parsed = JSON.parse(file.text);
    } catch {
      throw failure(422, 'invalid-json', 'The file is not valid JSON.');
    }
    if (!isMindmapDocument(parsed) && !Array.isArray(parsed?.maps)) {
      throw failure(422, 'invalid-map', 'The file does not contain a mind map.');
    }
    return {
      ok: true, action: 'read', path: filePath, text: file.text,
      mtimeMs: file.mtimeMs, size: file.size,
    };
  }

  async function createFile(message) {
    const workspaceDir = absoluteDirectory(message.workspaceDir);
    if (workspaceDir === null) throw failure(400, 'workspace-required', 'An absolute workspace directory is required.');
    const workspace = await fs.stat(workspaceDir);
    if (!workspace.isDirectory()) throw failure(422, 'workspace-not-directory', 'The workspace path is not a directory.');
    const targetDir = path.join(workspaceDir, MINDMAP_SUBDIR);
    await fs.mkdir(targetDir, { recursive: true });
    const base = slugifyTitle(message.name ?? message.title ?? message.map?.title);
    const text = contentText(message.map);
    const mapId = typeof message.map?.id === 'string' && message.map.id ? message.map.id : null;
    if (mapId && createdByMapId.has(mapId)) {
      const existingPath = createdByMapId.get(mapId);
      try {
        const existing = await readLimited(existingPath, maxFileBytes);
        if (JSON.parse(existing.text)?.id === mapId) {
          if (existing.text !== text) {
            // The first response may have been lost after the user kept
            // editing. The retry still owns this map id, so bring the file
            // up to date instead of reporting older content as saved.
            await atomicWrite(existingPath, text);
            const updated = await fs.lstat(existingPath);
            return {
              ok: true, action: 'create', path: existingPath, name: path.basename(existingPath),
              mtimeMs: updated.mtimeMs, size: updated.size, created: false,
            };
          }
          return {
            ok: true, action: 'create', path: existingPath, name: path.basename(existingPath),
            mtimeMs: existing.mtimeMs, size: existing.size, created: false,
          };
        }
      } catch {
        // The remembered file was removed or replaced; create a fresh one.
      }
      createdByMapId.delete(mapId);
    }
    for (let index = 1; index <= 10000; index++) {
      const filename = index === 1 ? `${base}${MINDMAP_FILE_EXT}` : `${base}-${index}${MINDMAP_FILE_EXT}`;
      const target = path.join(targetDir, filename);
      try {
        await fs.writeFile(target, text, { encoding: 'utf8', flag: 'wx' });
        if (mapId) createdByMapId.set(mapId, target);
        const info = await fs.stat(target);
        return {
          ok: true, action: 'create', path: target, name: filename,
          mtimeMs: info.mtimeMs, size: info.size, created: true,
        };
      } catch (error) {
        if (error?.code === 'EEXIST') continue;
        throw error;
      }
    }
    throw failure(409, 'name-exhausted', 'No free filename could be found for this map.');
  }

  async function writeFile(message) {
    const filePath = resolveInputPath(message.path, message.workspaceDir);
    const current = await readLimited(filePath, maxFileBytes);
    let parsed;
    try {
      parsed = JSON.parse(current.text);
    } catch {
      throw failure(422, 'not-a-mindmap-file', 'The target file is not a mind map file.');
    }
    const single = parsed?.map && typeof parsed.map === 'object' ? parsed.map : parsed;
    if (Array.isArray(parsed?.maps) || !isMindmapDocument(single)) {
      throw failure(409, 'not-a-mindmap-file', 'The target path is not a single mind map file.');
    }
    const text = contentText(message.map);
    await atomicWrite(filePath, text);
    const updated = await fs.lstat(filePath);
    return {
      ok: true, action: 'write', path: filePath, mtimeMs: updated.mtimeMs, size: updated.size,
    };
  }

  /** Read the mind map files directly inside one directory, skipping non-files. */
  async function readMapEntries(targetDir) {
    let entries;
    try {
      entries = await fs.readdir(targetDir, { withFileTypes: true });
    } catch (error) {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(MINDMAP_FILE_EXT)) continue;
      const filePath = path.join(targetDir, entry.name);
      try {
        const info = await fs.lstat(filePath);
        if (!info.isFile() || info.size > maxFileBytes) continue;
        let title = entry.name.slice(0, -MINDMAP_FILE_EXT.length);
        try {
          const parsed = JSON.parse(await fs.readFile(filePath, 'utf8'));
          const candidate = parsed?.map && typeof parsed.map === 'object' ? parsed.map : parsed;
          if (isMindmapDocument(candidate) && typeof candidate.title === 'string' && candidate.title.trim()) {
            title = candidate.title.trim();
          }
        } catch {
          // Keep the filename as the display title when the file cannot be parsed.
        }
        files.push({ path: filePath, name: entry.name, title, mtimeMs: info.mtimeMs, size: info.size });
      } catch {
        // Skip entries that vanished or became unreadable while listing.
      }
    }
    return files;
  }

  async function listFiles(message) {
    if (typeof message.path === 'string' && message.path.trim()) {
      const selectedDir = resolveInputPath(message.path, message.workspaceDir);
      const info = await fs.stat(selectedDir);
      if (!info.isDirectory()) throw failure(422, 'not-a-directory', 'That path is not a directory.');
      const files = await readMapEntries(selectedDir);
      const nestedDir = path.join(selectedDir, MINDMAP_SUBDIR);
      if (nestedDir !== selectedDir) {
        const seen = new Set(files.map(file => file.path));
        for (const file of await readMapEntries(nestedDir)) {
          if (!seen.has(file.path)) files.push(file);
        }
      }
      files.sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name));
      return { ok: true, action: 'list', dir: selectedDir, files };
    }
    const workspaceDir = absoluteDirectory(message.workspaceDir);
    if (workspaceDir === null) throw failure(400, 'workspace-required', 'An absolute workspace directory is required.');
    const targetDir = path.join(workspaceDir, MINDMAP_SUBDIR);
    const files = await readMapEntries(targetDir);
    files.sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name));
    return { ok: true, action: 'list', dir: targetDir, files };
  }

  /** Ask the Host desktop to show its native file/folder dialog and echo the chosen path. */
  async function pickFilePath(message) {
    const initialDir = absoluteDirectory(message.workspaceDir);
    const title = typeof message.title === 'string' && message.title.trim()
      ? message.title.trim().slice(0, 120)
      : undefined;
    const mode = message.mode === 'directory' ? 'directory' : 'file';
    let picked;
    try {
      picked = await pickFile({ title, initialDir, mode });
    } catch (error) {
      const unavailable = error?.code === 'picker-unavailable';
      throw failure(500, unavailable ? 'picker-unavailable' : 'picker-failed',
        error instanceof Error ? error.message : String(error));
    }
    if (picked === null || picked === undefined || picked === '') {
      return { ok: true, action: 'pick', cancelled: true };
    }
    if (typeof picked !== 'string' || !path.isAbsolute(picked)) {
      throw failure(500, 'picker-failed', 'The file picker returned an invalid path.');
    }
    const resolved = path.resolve(picked);
    if (mode === 'directory') {
      const info = await fs.stat(resolved);
      if (!info.isDirectory()) throw failure(422, 'not-a-directory', 'That path is not a directory.');
    }
    return { ok: true, action: 'pick', cancelled: false, path: resolved, mode };
  }

  return async function handleMindmapFileRequest(request) {
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { allow: 'POST' } });
    }
    try {
      const raw = await request.text();
      if (Buffer.byteLength(raw, 'utf8') > maxRequestBytes) {
        throw failure(413, 'request-too-large', 'The request is too large.');
      }
      let message;
      try {
        message = JSON.parse(raw);
      } catch {
        throw failure(400, 'invalid-json', 'The request body is not valid JSON.');
      }
      if (!message || typeof message !== 'object') throw failure(400, 'invalid-request', 'The request is not an object.');
      switch (message.action) {
        case 'read':
          return json(200, await readFile(message.path, message.workspaceDir));
        case 'create':
          return json(200, await createFile(message));
        case 'write':
          return json(200, await writeFile(message));
        case 'list':
          return json(200, await listFiles(message));
        case 'pick':
          return json(200, await pickFilePath(message));
        default:
          throw failure(400, 'unknown-action', 'Unknown file action.');
      }
    } catch (error) {
      return json(statusForError(error), {
        ok: false,
        error: { code: codeForError(error), message: errorMessage(error) },
      });
    }
  };
}

/** Register the configured Host file route on the authenticated Connection channel. */
export function registerMindmapFileRoute(ctx) {
  const handler = createMindmapFileHandler();
  return ctx.effect(() => ctx.connection.fetch.register({
    path: MINDMAP_FILE_ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: request => handler(request),
  }), 'mindmap: workspace file route');
}
