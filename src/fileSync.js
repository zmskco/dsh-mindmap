/**
 * Debounced, serialized synchronization between the in-memory map library and
 * Host-side workspace files. Files bound to a map are authoritative; maps with
 * no bound file are created under the active session workspace on first sync.
 */

import {
  FileApiError, mindmapFileApi,
} from './fileClient.js';
import {
  fileFingerprint, fingerprintSnapshot, normalizeImportedMaps, snapshotForDisk,
} from './state.js';

const CREATE_DELAY_MS = 40;
const WATCH_DELAY_MS = 350;
const RETRY_DELAY_MS = 80;

/** Parse one disk map file, rejecting multi-map library envelopes for live binding. */
export function parseSingleMapText(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (Array.isArray(parsed?.maps)) return null;
  const prepared = normalizeImportedMaps(parsed);
  return prepared.maps.length === 1 && prepared.skipped === 0 ? prepared.maps[0] : null;
}

/** Localized, compact error text for status rows and notices. */
export function fileErrorText(error, t) {
  const code = error?.code;
  const map = {
    'network': 'fileError.network',
    'not-found': 'fileError.notFound',
    'permission-denied': 'fileError.permission',
    'disk-full': 'fileError.diskFull',
    'file-too-large': 'fileError.tooLarge',
    'request-too-large': 'fileError.tooLarge',
    'workspace-required': 'fileError.noWorkspace',
    'workspace-not-directory': 'fileError.noWorkspace',
    'invalid-map': 'fileError.invalidMap',
    'invalid-json': 'fileError.invalidMap',
    'not-a-file': 'fileError.invalidMap',
    'not-a-mindmap-file': 'fileError.invalidMap',
    'path-required': 'fileError.pathRequired',
    'absolute-path-required': 'fileError.relativePath',
    'symlink-unsupported': 'fileError.symlink',
  };
  return t(map[code] ?? 'fileError.generic');
}

function pathKeyOf(mapId, filePath) {
  return `${mapId}\u0000${String(filePath ?? '').replace(/\\/g, '/').toLowerCase()}`;
}

export class WorkspaceFileSync {
  /**
   * @param {object} options
   * @param {ReturnType<import('./fileClient.js').createMindmapFileApi>} [options.api]
   * @param {() => (key: string, params?: object) => string} [options.getTranslate]
   * @param {() => { maps: Array }} [options.getLibrary]
   * @param {(id: string) => object | undefined} [options.getMap]
   * @param {(mapId: string, file: object) => void} [options.onAttachFile]
   * @param {(mapId: string, content: object, file: object) => void} [options.onHydrateMap]
   * @param {(mapId: string, state: object) => void} [options.onStatus]
   * @param {(notice: object) => void} [options.onNotice]
   */
  constructor(options = {}) {
    this.api = options.api ?? mindmapFileApi;
    this.getTranslate = options.getTranslate ?? (() => key => key);
    this.getLibrary = options.getLibrary ?? (() => []);
    this.getMap = options.getMap ?? (() => undefined);
    this.onAttachFile = options.onAttachFile ?? (() => {});
    this.onHydrateMap = options.onHydrateMap ?? (() => {});
    this.onStatus = options.onStatus ?? (() => {});
    this.onNotice = options.onNotice ?? (() => {});
    this.workspaceDir = undefined;
    this.timer = null;
    this.running = false;
    this.pending = false;
    this.disposed = false;
    this.closing = false;
    this.paths = new Map();
    this.lastSaved = new Map();
    this.statuses = new Map();
    this.notified = new Map();
  }

  /** Feed every library/workspace change; edits are debounced and serialized. */
  update(library, workspaceDir) {
    if (this.disposed || this.closing) return;
    const previous = this.workspaceDir;
    const next = workspaceDir && typeof workspaceDir === 'string' ? workspaceDir : null;
    this.workspaceDir = next;
    const changedWorkspace = previous !== next;
    this.library = library;
    this.markDirtyStatuses(library);
    if (this.running) {
      this.pending = true;
      return;
    }
    if (this.timer !== null) clearTimeout(this.timer);
    const first = previous === undefined;
    const delay = first || changedWorkspace ? CREATE_DELAY_MS : WATCH_DELAY_MS;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.drain();
    }, delay);
  }

  /**
   * Show "saving" as soon as an edit makes a bound map differ from the content
   * last confirmed on disk, instead of waiting for the debounce to expire.
   * Errors and reads stay visible until the write actually starts.
   */
  markDirtyStatuses(library) {
    if (!library || !Array.isArray(library.maps)) return;
    for (const map of library.maps) {
      const filePath = map.file?.path || this.paths.get(map.id);
      if (!filePath || !map.file?.snapshot) continue;
      if (fileFingerprint(map) === map.file.snapshot) continue;
      const current = this.statuses.get(map.id);
      if (current && current.state !== 'saved') continue;
      this.pushStatus(map.id, { state: 'saving', path: filePath });
    }
  }

  /** Force a pass without waiting for an edit (used after explicit imports/reloads). */
  kick() {
    if (this.disposed || this.closing) return;
    if (this.running) {
      this.pending = true;
      return;
    }
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.drain();
    }, 0);
  }

  /** Start a pass now without closing the synchronizer; used when a view unmounts or hides. */
  flush() {
    if (this.disposed || this.closing) return;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.running) {
      this.pending = true;
      return;
    }
    this.pending = false;
    void this.drain();
  }

  dispose() {
    if (this.closing) return;
    this.closing = true;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
      this.pending = true;
    }
    if (this.running) return;
    if (this.pending) {
      this.pending = false;
      void this.drain();
    } else {
      this.disposed = true;
    }
  }

  async drain() {
    if (this.running || this.disposed) return;
    this.running = true;
    this.pending = false;
    try {
      await this.syncOnce();
    } catch (error) {
      // A single unexpected failure must not break later synchronization passes.
      this.pushStatus('__sync__', { state: 'error', message: String(error?.message ?? error) });
    } finally {
      this.running = false;
      if (this.disposed) {
        // The final pass already ran and has nothing left to schedule.
      } else if (this.pending) {
        this.pending = false;
        if (this.timer !== null) clearTimeout(this.timer);
        if (this.closing) {
          void this.drain();
        } else {
          this.timer = setTimeout(() => {
            this.timer = null;
            void this.drain();
          }, RETRY_DELAY_MS);
        }
      } else if (this.closing) {
        this.disposed = true;
      }
    }
  }

  getStatus(mapId) {
    return this.statuses.get(mapId);
  }

  pushStatus(mapId, next) {
    if (mapId === '__sync__') return;
    const previous = this.statuses.get(mapId);
    if (previous && previous.state === next.state && previous.path === next.path && previous.message === next.message) return;
    const clean = { ...next };
    if (clean.message === undefined) delete clean.message;
    if (clean.path === undefined) delete clean.path;
    if (clean.mtimeMs === undefined) delete clean.mtimeMs;
    this.statuses.set(mapId, clean);
    this.onStatus(mapId, clean);
  }

  normalizedReason(error, t) {
    return fileErrorText(error, t);
  }

  notifyOnce(key, message, notice) {
    if (this.notified.get(key) === message) return;
    this.notified.set(key, message);
    this.onNotice(notice);
  }

  clearNotice(key) {
    this.notified.delete(key);
  }

  /** Forget bindings and baselines for maps that have left the library. */
  pruneRemoved(library) {
    const ids = new Set(library.maps.map(map => map.id));
    for (const id of [...this.paths.keys()]) {
      if (!ids.has(id)) this.paths.delete(id);
    }
    for (const key of [...this.lastSaved.keys()]) {
      if (!ids.has(key.split('\u0000', 1)[0])) this.lastSaved.delete(key);
    }
    for (const id of [...this.statuses.keys()]) {
      if (!ids.has(id)) this.statuses.delete(id);
    }
  }

  async syncOnce() {
    const library = this.getLibrary();
    if (!library || !Array.isArray(library.maps)) return;
    this.pruneRemoved(library);
    for (const original of library.maps) {
      if (this.disposed) return;
      const latest = this.getMap(original.id);
      if (!latest) continue;
      await this.syncMap(latest);
      // A running pass keeps going through the snapshot it started with; edits
      // arrive as a pending pass through update().
    }
  }

  async syncMap(map) {
    const t = this.getTranslate();
    const title = map.title || t('app.untitled');
    let filePath = map.file?.path || this.paths.get(map.id) || null;

    if (filePath) {
      const previousPath = this.paths.get(map.id);
      const key = pathKeyOf(map.id, filePath);
      if (previousPath && pathKeyOf(map.id, previousPath) !== key) {
        for (const knownKey of [...this.lastSaved.keys()]) {
          if (knownKey.split('\u0000', 1)[0] === map.id) this.lastSaved.delete(knownKey);
        }
      }
      this.paths.set(map.id, filePath);
      if (!map.file?.path) {
        const recovered = this.lastSaved.get(key);
        if (recovered) {
          this.onAttachFile(map.id, { path: filePath, snapshot: fingerprintSnapshot(recovered) });
        }
      }
      if (!this.lastSaved.has(key)) {
        // A persisted baseline lets us distinguish a clean cache (read the
        // file) from local edits not yet acknowledged by disk (keep and write
        // them). Without a baseline, disk is the only source we know.
        const baseline = map.file?.snapshot;
        if (!baseline || fileFingerprint(map) === baseline) {
          await this.hydrateMap(map, filePath, key);
          return;
        }
      }
      if (snapshotForDisk(map) === this.lastSaved.get(key)) {
        if (this.statuses.get(map.id)?.state !== 'saved') {
          this.pushStatus(map.id, { state: 'saved', path: filePath });
        }
        return;
      }
      const sent = snapshotForDisk(map);
      this.pushStatus(map.id, { state: 'saving', path: filePath });
      try {
        const result = await this.api.write(filePath, map);
        const savedPath = result.path || filePath;
        this.paths.set(map.id, savedPath);
        this.lastSaved.set(key, sent);
        this.clearNotice(`write:${key}`);
        if (savedPath !== filePath) {
          const newKey = pathKeyOf(map.id, savedPath);
          this.lastSaved.set(newKey, sent);
        }
        this.onAttachFile(map.id, { path: savedPath, mtimeMs: result.mtimeMs, snapshot: fingerprintSnapshot(sent) });
        const after = this.getMap(map.id);
        const stillDirty = after && snapshotForDisk(after) !== sent;
        this.pushStatus(map.id, { state: stillDirty ? 'saving' : 'saved', path: savedPath, mtimeMs: result.mtimeMs });
      } catch (error) {
        const reason = this.normalizedReason(error, t);
        this.pushStatus(map.id, {
          state: error?.code === 'not-found' ? 'missing' : 'error',
          path: filePath, message: reason,
        });
        this.notifyOnce(`write:${key}`, reason, {
          key: error?.code === 'not-found' ? 'notice.fileMissing' : 'notice.fileSaveFailed',
          params: { title, reason },
          tone: 'error',
        });
      }
      return;
    }

    if (!this.workspaceDir) {
      this.pushStatus(map.id, { state: 'local' });
      return;
    }
    const sent = snapshotForDisk(map);
    this.pushStatus(map.id, { state: 'saving' });
    try {
      const result = await this.api.create(this.workspaceDir, title, map);
      const savedPath = result.path;
      const key = pathKeyOf(map.id, savedPath);
      this.paths.set(map.id, savedPath);
      this.lastSaved.set(key, sent);
      this.clearNotice(`create:${map.id}`);
      this.onAttachFile(map.id, { path: savedPath, mtimeMs: result.mtimeMs, snapshot: fingerprintSnapshot(sent) });
      const after = this.getMap(map.id);
      const stillDirty = after && snapshotForDisk(after) !== sent;
      this.pushStatus(map.id, { state: stillDirty ? 'saving' : 'saved', path: savedPath, mtimeMs: result.mtimeMs });
    } catch (error) {
      const reason = this.normalizedReason(error, t);
      this.pushStatus(map.id, { state: 'error', message: reason });
      this.notifyOnce(`create:${map.id}`, reason, {
        key: 'notice.fileCreateFailed',
        params: { title, reason },
        tone: 'error',
      });
    }
  }

  async hydrateMap(map, filePath, key) {
    const t = this.getTranslate();
    const title = map.title || t('app.untitled');
    const before = snapshotForDisk(map);
    this.pushStatus(map.id, { state: 'loading', path: filePath });
    try {
      const result = await this.api.read(filePath, this.workspaceDir);
      const diskMap = parseSingleMapText(result.text);
      if (!diskMap) {
        throw new FileApiError('The file is not a single mind map.', { code: 'invalid-map', status: 422 });
      }
      diskMap.id = map.id;
      const diskPath = result.path || filePath;
      const diskKey = pathKeyOf(map.id, diskPath);
      const diskSnapshot = snapshotForDisk(diskMap);
      this.paths.set(map.id, diskPath);
      this.lastSaved.set(diskKey, diskSnapshot);
      if (diskKey !== key) this.lastSaved.delete(key);
      this.clearNotice(`read:${diskKey}`);
      const latest = this.getMap(map.id);
      if (!latest) return;
      if (snapshotForDisk(latest) !== before) {
        // Local edits arrived while the read was in flight; they win and a later
        // pass writes them back to the file.
        this.pushStatus(map.id, { state: 'saving', path: diskPath });
        return;
      }
      this.onHydrateMap(map.id, diskMap, {
        path: diskPath,
        mtimeMs: result.mtimeMs,
        snapshot: fingerprintSnapshot(diskSnapshot),
      });
      this.pushStatus(map.id, { state: 'saved', path: diskPath, mtimeMs: result.mtimeMs });
    } catch (error) {
      const reason = this.normalizedReason(error, t);
      const missing = error?.code === 'not-found';
      this.pushStatus(map.id, { state: missing ? 'missing' : 'error', path: filePath, message: reason });
      this.notifyOnce(`read:${key}`, reason, {
        key: missing ? 'notice.fileMissing' : 'notice.fileReadFailed',
        params: { title, reason },
        tone: 'error',
      });
    }
  }
}
