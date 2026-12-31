import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { addChild, createMap } from '../src/model.js';
import {
  createMindmapFileHandler, isMindmapDocument, slugifyTitle,
} from '../src/host-files.js';

async function post(handler, message, raw) {
  const request = new Request('http://localhost/api/mindmap/file', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: raw ?? JSON.stringify(message),
  });
  const response = await handler(request);
  return { status: response.status, body: await response.json() };
}

function sample(title = 'Project plan') {
  const map = createMap({ title, rootText: 'Root', theme: 'ocean' });
  const child = addChild(map, map.rootId, 'First topic');
  addChild(map, child, 'Nested topic');
  return map;
}

test('titles become safe filenames and map documents are recognized', () => {
  assert.equal(slugifyTitle('  Project: Launch / 2026?  '), 'Project-Launch-2026');
  assert.equal(slugifyTitle('项目 计划'), '项目-计划');
  assert.equal(slugifyTitle('../../evil'), 'evil');
  assert.equal(slugifyTitle('CON'), 'CON-map');
  assert.equal(slugifyTitle('nul.notes'), 'nul-map.notes');
  assert.equal(slugifyTitle('LPT1.backup'), 'LPT1-map.backup');
  assert.equal(slugifyTitle(''), 'untitled-map');
  const map = sample();
  assert.equal(isMindmapDocument(map), true);
  assert.equal(isMindmapDocument({ map }), true);
  assert.equal(isMindmapDocument({ maps: [map] }), false);
  assert.equal(isMindmapDocument({ nodes: {} }), false);
  assert.equal(isMindmapDocument(null), false);
});

test('create writes unique files under workspace/mindmaps and strips runtime metadata', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-host-'));
  try {
    const handler = createMindmapFileHandler();
    const map = sample();
    map.file = { path: 'C:/should/not/leak.json' };
    map.view = { x: 12, y: 34, zoom: 1.2 };
    const first = await post(handler, { action: 'create', workspaceDir: workspace, title: map.title, map });
    assert.equal(first.status, 200);
    assert.equal(first.body.ok, true);
    assert.equal(first.body.created, true);
    assert.equal(first.body.name, 'Project-plan.mindmap.json');
    assert.equal(first.body.path, path.join(workspace, 'mindmaps', 'Project-plan.mindmap.json'));
    const onDisk = JSON.parse(await readFile(first.body.path, 'utf8'));
    assert.equal(onDisk.title, 'Project plan');
    assert.equal(onDisk.file, undefined);
    assert.equal(onDisk.view, undefined);
    assert.equal(onDisk.nodes[map.rootId].children.length, 1);

    const another = structuredClone(map);
    another.id = 'another-map-id';
    const second = await post(handler, { action: 'create', workspaceDir: workspace, title: map.title, map: another });
    assert.equal(second.status, 200);
    assert.equal(second.body.name, 'Project-plan-2.mindmap.json');
    assert.notEqual(second.body.path, first.body.path);
    assert.equal(JSON.parse(await readFile(second.body.path, 'utf8')).title, 'Project plan');

    const retried = await post(handler, { action: 'create', workspaceDir: workspace, title: map.title, map });
    assert.equal(retried.status, 200);
    assert.equal(retried.body.path, first.body.path, 'a retried create with the same map id is idempotent');
    assert.equal(retried.body.created, false);
    assert.equal((await readdir(path.join(workspace, 'mindmaps'))).length, 2);

    map.title = 'Retry after an edit';
    const retriedWithEdit = await post(handler, { action: 'create', workspaceDir: workspace, title: map.title, map });
    assert.equal(retriedWithEdit.status, 200);
    assert.equal(retriedWithEdit.body.path, first.body.path);
    assert.equal(retriedWithEdit.body.created, false);
    assert.equal(JSON.parse(await readFile(first.body.path, 'utf8')).title, 'Retry after an edit', 'the retry updates the file it owns');
    assert.equal((await readdir(path.join(workspace, 'mindmaps'))).length, 2);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('write saves back to the same path, read resolves relative paths, and metadata stays local', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-host-'));
  try {
    const handler = createMindmapFileHandler();
    const map = sample('Draft');
    const created = await post(handler, { action: 'create', workspaceDir: workspace, title: 'Draft', map });
    assert.equal(created.status, 200);
    const filePath = created.body.path;

    const updated = structuredClone(map);
    updated.title = 'Revised title';
    updated.nodes[map.rootId].text = 'Changed root';
    updated.file = { path: filePath };
    updated.view = { x: 1, y: 2, zoom: 0.8 };
    const written = await post(handler, { action: 'write', path: filePath, map: updated });
    assert.equal(written.status, 200);
    assert.equal(written.body.path, filePath);
    const onDisk = JSON.parse(await readFile(filePath, 'utf8'));
    assert.equal(onDisk.title, 'Revised title');
    assert.equal(onDisk.nodes[map.rootId].text, 'Changed root');
    assert.equal(onDisk.file, undefined);
    assert.equal(onDisk.view, undefined);

    const read = await post(handler, {
      action: 'read', path: path.join('mindmaps', 'Draft.mindmap.json'), workspaceDir: workspace,
    });
    assert.equal(read.status, 200);
    assert.equal(read.body.path, filePath);
    assert.equal(JSON.parse(read.body.text).title, 'Revised title');
    assert.ok(read.body.mtimeMs > 0);

    const relativeWithoutWorkspace = await post(handler, { action: 'read', path: 'mindmaps/Draft.mindmap.json' });
    assert.equal(relativeWithoutWorkspace.status, 400);
    assert.equal(relativeWithoutWorkspace.body.error.code, 'absolute-path-required');
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('existing valid map files can be re-approved after a Host reload; other JSON files are protected', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-host-'));
  try {
    const external = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-ext-'));
    try {
      const map = sample('External');
      const validPath = path.join(external, 'external.mindmap.json');
      await writeFile(validPath, JSON.stringify(map), 'utf8');
      const untouched = await writeFile(path.join(external, 'notes.json'), JSON.stringify({ hello: 'world' }), 'utf8');

      // A fresh handler has no allowed-path history. A valid existing map file
      // is accepted, while an unrelated JSON file is never overwritten.
      const fresh = createMindmapFileHandler();
      const rewritten = structuredClone(map);
      rewritten.title = 'External updated';
      const written = await post(fresh, { action: 'write', path: validPath, map: rewritten });
      assert.equal(written.status, 200);
      assert.equal(JSON.parse(await readFile(validPath, 'utf8')).title, 'External updated');
      const refused = await post(fresh, { action: 'write', path: path.join(external, 'notes.json'), map: rewritten });
      assert.equal(refused.status, 409);
      assert.equal(refused.body.error.code, 'not-a-mindmap-file');
      assert.equal(await readFile(path.join(external, 'notes.json'), 'utf8'), JSON.stringify({ hello: 'world' }));
      assert.equal(untouched, undefined);

      const missing = await post(fresh, { action: 'write', path: path.join(external, 'missing.mindmap.json'), map });
      assert.equal(missing.status, 404);
      assert.equal(missing.body.error.code, 'not-found');
    } finally {
      await rm(external, { recursive: true, force: true });
    }
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('reading a library file does not authorize overwriting that library with one map', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-host-'));
  try {
    const handler = createMindmapFileHandler();
    const libraryPath = path.join(workspace, 'library.json');
    await writeFile(libraryPath, JSON.stringify({ version: 1, maps: [sample('One'), sample('Two')] }, null, 2), 'utf8');
    const read = await post(handler, { action: 'read', path: libraryPath });
    assert.equal(read.status, 200);
    assert.equal(JSON.parse(read.body.text).maps.length, 2);

    const written = await post(handler, { action: 'write', path: libraryPath, map: sample('Overwrite') });
    assert.equal(written.status, 409);
    assert.equal(written.body.error.code, 'not-a-mindmap-file');
    const onDisk = JSON.parse(await readFile(libraryPath, 'utf8'));
    assert.equal(onDisk.maps.length, 2, 'the library file was left intact');
    assert.deepEqual(onDisk.maps.map(map => map.title), ['One', 'Two']);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('symbolic links are rejected consistently for map reads and writes', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-host-'));
  const originalLstat = fs.lstat;
  try {
    const linkPath = path.join(workspace, 'linked.mindmap.json');
    await writeFile(linkPath, JSON.stringify(sample('Linked target')), 'utf8');
    // Creating real file symlinks on Windows may require Developer Mode. Mock
    // only lstat's verdict so the Host's uniform rejection path is still tested.
    fs.lstat = async (candidate, ...rest) => {
      if (path.resolve(String(candidate)) === path.resolve(linkPath)) {
        return { isSymbolicLink: () => true, isFile: () => false };
      }
      return originalLstat.call(fs, candidate, ...rest);
    };
    const handler = createMindmapFileHandler();
    const read = await post(handler, { action: 'read', path: linkPath });
    assert.equal(read.status, 422);
    assert.equal(read.body.error.code, 'symlink-unsupported');
    const written = await post(handler, { action: 'write', path: linkPath, map: sample('Overwrite') });
    assert.equal(written.status, 422);
    assert.equal(written.body.error.code, 'symlink-unsupported');
    assert.equal(JSON.parse(await readFile(linkPath, 'utf8')).title, 'Linked target');
  } finally {
    fs.lstat = originalLstat;
    await rm(workspace, { recursive: true, force: true });
  }
});

test('the Windows replace fallback installs the new map, keeps the original on failure and cleans up', async (t) => {
  if (process.platform !== 'win32') {
    t.skip('the replace-retry fallback is Windows-specific');
    return;
  }
  const workspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-host-'));
  const originalRename = fs.rename;
  try {
    const filePath = path.join(workspace, 'locked.mindmap.json');
    await writeFile(filePath, JSON.stringify(sample('Before lock')), 'utf8');
    let lockOnce = true;
    fs.rename = async (from, to) => {
      if (lockOnce && String(from).endsWith('.tmp') && path.resolve(String(to)) === path.resolve(filePath)) {
        lockOnce = false;
        const error = new Error('simulated Windows replace refusal');
        error.code = 'EPERM';
        throw error;
      }
      return originalRename.call(fs, from, to);
    };
    const handler = createMindmapFileHandler();
    const written = await post(handler, { action: 'write', path: filePath, map: sample('After lock') });
    assert.equal(written.status, 200);
    assert.equal(JSON.parse(await readFile(filePath, 'utf8')).title, 'After lock');
    assert.deepEqual(await readdir(workspace), ['locked.mindmap.json'], 'no temp or backup file remains');

    // If the replacement still fails, the original must be restored.
    let remaining = 2;
    fs.rename = async (from, to) => {
      if (remaining > 0 && String(from).endsWith('.tmp') && path.resolve(String(to)) === path.resolve(filePath)) {
        remaining -= 1;
        const error = new Error('simulated persistent replace refusal');
        error.code = 'EPERM';
        throw error;
      }
      return originalRename.call(fs, from, to);
    };
    const failed = await post(handler, { action: 'write', path: filePath, map: sample('Never written') });
    assert.equal(failed.status, 403);
    assert.equal(failed.body.error.code, 'permission-denied');
    assert.equal(JSON.parse(await readFile(filePath, 'utf8')).title, 'After lock');
    assert.deepEqual(await readdir(workspace), ['locked.mindmap.json']);
  } finally {
    fs.rename = originalRename;
    await rm(workspace, { recursive: true, force: true });
  }
});

test('the host route validates methods, JSON, actions, sizes and workspace directories', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-host-'));
  try {
    const handler = createMindmapFileHandler();
    const get = await handler(new Request('http://localhost/api/mindmap/file', { method: 'GET' }));
    assert.equal(get.status, 405);
    const badJson = await post(handler, null, '{nope');
    assert.equal(badJson.status, 400);
    assert.equal(badJson.body.error.code, 'invalid-json');
    const unknown = await post(handler, { action: 'delete' });
    assert.equal(unknown.status, 400);
    assert.equal(unknown.body.error.code, 'unknown-action');
    const missingPath = await post(handler, { action: 'read', path: '   ' });
    assert.equal(missingPath.status, 400);
    assert.equal(missingPath.body.error.code, 'path-required');
    const noWorkspace = await post(handler, { action: 'create', workspaceDir: path.join(workspace, 'nope'), title: 'X', map: sample() });
    assert.equal(noWorkspace.status, 404);
    const invalidMap = await post(handler, { action: 'create', workspaceDir: workspace, title: 'X', map: { nope: true } });
    assert.equal(invalidMap.status, 422);
    assert.equal(invalidMap.body.error.code, 'invalid-map');

    const tiny = createMindmapFileHandler({ maxRequestBytes: 20 });
    const tooLarge = await post(tiny, { action: 'read', path: workspace });
    assert.equal(tooLarge.status, 413);
    assert.equal(tooLarge.body.error.code, 'request-too-large');

    const invalidJsonFile = path.join(workspace, 'broken.json');
    await writeFile(invalidJsonFile, '{broken', 'utf8');
    // An explicit read reports invalid JSON; it must not surface as an unhandled 500.
    const readBroken = await post(handler, { action: 'read', path: invalidJsonFile });
    assert.equal(readBroken.status, 422);
    assert.equal(readBroken.body.error.code, 'invalid-json');

    const libraryFile = path.join(workspace, 'library.json');
    await writeFile(libraryFile, JSON.stringify({ version: 1, maps: [sample(), sample('Second')] }), 'utf8');
    const libraryRead = await post(handler, { action: 'read', path: libraryFile });
    assert.equal(libraryRead.status, 200);
    assert.equal(JSON.parse(libraryRead.body.text).maps.length, 2);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('list returns mindmap files in workspace/mindmaps with titles and skips other files', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-host-'));
  try {
    const handler = createMindmapFileHandler();
    const mapA = sample('Project plan');
    const createdA = await post(handler, { action: 'create', workspaceDir: workspace, title: mapA.title, map: mapA });
    assert.equal(createdA.status, 200);
    const mapB = sample('周报');
    const createdB = await post(handler, { action: 'create', workspaceDir: workspace, title: mapB.title, map: mapB });
    assert.equal(createdB.status, 200);
    const dir = path.join(workspace, 'mindmaps');
    await writeFile(path.join(dir, 'notes.txt'), 'not a map', 'utf8');
    await writeFile(path.join(dir, 'other.json'), '{}', 'utf8');
    await mkdir(path.join(dir, 'nested.mindmap.json'));

    const listed = await post(handler, { action: 'list', workspaceDir: workspace });
    assert.equal(listed.status, 200);
    assert.equal(listed.body.ok, true);
    assert.equal(listed.body.dir, dir);
    const names = listed.body.files.map(file => file.name).sort();
    assert.deepEqual(names, ['Project-plan.mindmap.json', '周报.mindmap.json']);
    const byName = Object.fromEntries(listed.body.files.map(file => [file.name, file]));
    assert.equal(byName['Project-plan.mindmap.json'].title, 'Project plan');
    assert.equal(byName['周报.mindmap.json'].title, '周报');
    assert.ok(byName['Project-plan.mindmap.json'].mtimeMs > 0);
    assert.ok(byName['Project-plan.mindmap.json'].size > 0);
    assert.equal(byName['Project-plan.mindmap.json'].path, createdA.body.path);

    const emptyWorkspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-empty-'));
    try {
      const empty = await post(handler, { action: 'list', workspaceDir: emptyWorkspace });
      assert.equal(empty.status, 200);
      assert.deepEqual(empty.body.files, []);
    } finally {
      await rm(emptyWorkspace, { recursive: true, force: true });
    }
    const missing = await post(handler, { action: 'list' });
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error.code, 'workspace-required');
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('pick asks the Host picker for a path and reports selection, cancellation and failure', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-pick-'));
  try {
    const chosen = path.join(workspace, 'chosen.mindmap.json');
    const requests = [];
    const handler = createMindmapFileHandler({
      pickFile: async options => {
        requests.push(options);
        return chosen;
      },
    });
    const picked = await post(handler, { action: 'pick', workspaceDir: workspace, title: 'Pick a map' });
    assert.equal(picked.status, 200);
    assert.equal(picked.body.ok, true);
    assert.equal(picked.body.action, 'pick');
    assert.equal(picked.body.cancelled, false);
    assert.equal(picked.body.path, chosen);
    assert.equal(picked.body.mode, 'file');
    assert.deepEqual(requests, [{ title: 'Pick a map', initialDir: workspace, mode: 'file' }]);

    const folderRequests = [];
    const folderHandler = createMindmapFileHandler({
      pickFile: async options => {
        folderRequests.push(options);
        return workspace;
      },
    });
    const folder = await post(folderHandler, { action: 'pick', workspaceDir: workspace, title: 'Pick a folder', mode: 'directory' });
    assert.equal(folder.status, 200);
    assert.equal(folder.body.path, workspace);
    assert.equal(folder.body.mode, 'directory');
    assert.deepEqual(folderRequests, [{ title: 'Pick a folder', initialDir: workspace, mode: 'directory' }]);

    const cancelled = await post(createMindmapFileHandler({ pickFile: async () => null }), { action: 'pick' });
    assert.equal(cancelled.status, 200);
    assert.deepEqual(cancelled.body, { ok: true, action: 'pick', cancelled: true });

    const relative = await post(createMindmapFileHandler({ pickFile: async () => 'relative.json' }), { action: 'pick' });
    assert.equal(relative.status, 500);
    assert.equal(relative.body.error.code, 'picker-failed');

    const unavailable = await post(createMindmapFileHandler({
      pickFile: async () => {
        const error = new Error('The system file picker is unavailable on the Host.');
        error.code = 'picker-unavailable';
        throw error;
      },
    }), { action: 'pick' });
    assert.equal(unavailable.status, 500);
    assert.equal(unavailable.body.error.code, 'picker-unavailable');
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('list accepts a chosen directory and includes its mindmaps subfolder', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-listdir-'));
  try {
    await writeFile(path.join(dir, 'Direct.mindmap.json'), JSON.stringify(sample('Direct map')), 'utf8');
    await mkdir(path.join(dir, 'mindmaps'));
    await writeFile(path.join(dir, 'mindmaps', 'Nested.mindmap.json'), JSON.stringify(sample('Nested map')), 'utf8');
    await writeFile(path.join(dir, 'notes.txt'), 'skip', 'utf8');
    const handler = createMindmapFileHandler();
    const listed = await post(handler, { action: 'list', path: dir });
    assert.equal(listed.status, 200);
    assert.equal(listed.body.ok, true);
    assert.equal(listed.body.dir, dir);
    assert.deepEqual(listed.body.files.map(file => file.name).sort(), ['Direct.mindmap.json', 'Nested.mindmap.json']);
    const byName = Object.fromEntries(listed.body.files.map(file => [file.name, file]));
    assert.equal(byName['Direct.mindmap.json'].title, 'Direct map');
    assert.equal(byName['Nested.mindmap.json'].title, 'Nested map');

    const notDir = await post(handler, { action: 'list', path: path.join(dir, 'Direct.mindmap.json') });
    assert.equal(notDir.status, 422);
    assert.equal(notDir.body.error.code, 'not-a-directory');

    const missing = await post(handler, { action: 'list', path: path.join(dir, 'missing') });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, 'not-found');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
