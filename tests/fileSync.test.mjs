import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addChild, createMap, setNodeText } from '../src/model.js';
import { fileFingerprint, mapForDisk } from '../src/state.js';
import { FileApiError } from '../src/fileClient.js';
import { WorkspaceFileSync, fileErrorText, parseSingleMapText } from '../src/fileSync.js';
import { currentMainSession, workspaceDirectoryOf } from '../src/workspacePath.js';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(predicate, message = 'condition', timeout = 2500) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) throw new Error(`timed out waiting for ${message}`);
    await delay(10);
  }
}

class FakeApi {
  constructor() {
    this.files = new Map();
    this.calls = [];
    this.failCreate = null;
    this.failRead = null;
    this.failWrite = null;
    this.counter = 0;
    this.writeDelayMs = 0;
  }
  seed(filePath, map) {
    this.files.set(filePath, { text: JSON.stringify(mapForDisk(map), null, 2), mtimeMs: 111 });
  }
  async read(path) {
    this.calls.push({ type: 'read', path });
    if (this.failRead) throw this.failRead;
    const entry = this.files.get(path);
    if (!entry) throw new FileApiError('File not found.', { code: 'not-found', status: 404 });
    return { ok: true, path, text: entry.text, mtimeMs: entry.mtimeMs };
  }
  async create(workspaceDir, title, map) {
    this.calls.push({ type: 'create', workspaceDir, title });
    if (this.failCreate) throw this.failCreate;
    this.counter += 1;
    const path = `${workspaceDir}/mindmaps/map-${this.counter}.mindmap.json`;
    this.files.set(path, { text: JSON.stringify(mapForDisk(map), null, 2), mtimeMs: 1000 + this.counter });
    return { ok: true, path, mtimeMs: 1000 + this.counter, name: `map-${this.counter}.mindmap.json` };
  }
  async write(path, map) {
    this.calls.push({ type: 'write', path });
    if (this.failWrite) throw this.failWrite;
    if (this.writeDelayMs > 0) await delay(this.writeDelayMs);
    this.files.set(path, { text: JSON.stringify(mapForDisk(map), null, 2), mtimeMs: Date.now() });
    return { ok: true, path, mtimeMs: Date.now() };
  }
  count(type) {
    return this.calls.filter(call => call.type === type).length;
  }
}

function setup(library) {
  const api = new FakeApi();
  const notices = [];
  const statuses = {};
  let currentLibrary = library;
  let sync;
  const t = key => key;
  sync = new WorkspaceFileSync({
    api,
    getTranslate: () => t,
    getLibrary: () => currentLibrary,
    getMap: id => currentLibrary.maps.find(map => map.id === id),
    onAttachFile: (mapId, file) => {
      currentLibrary = {
        ...currentLibrary,
        maps: currentLibrary.maps.map(map => map.id === mapId ? { ...map, file } : map),
      };
      sync.update(currentLibrary, currentLibrary.workspaceDir ?? sync.workspaceDir);
    },
    onHydrateMap: (mapId, content, file) => {
      currentLibrary = {
        ...currentLibrary,
        maps: currentLibrary.maps.map(map => map.id === mapId ? { ...content, id: map.id, file, ...(map.view ? { view: map.view } : {}) } : map),
      };
      sync.update(currentLibrary, sync.workspaceDir);
    },
    onStatus: (mapId, status) => { statuses[mapId] = status; },
    onNotice: notice => { notices.push(notice); },
  });
  return {
    api, notices, statuses, sync, t,
    get library() { return currentLibrary; },
    setLibrary(next) { currentLibrary = next; },
  };
}

test('workspace path helpers use the main-view Session projection with a group fallback', () => {
  const sessions = {
    byId: {
      other: { id: 'other', cwd: '/other', retainedBy: {}, projectionValues: {} },
      main: { id: 'main', cwd: '/fallback', retainedBy: { mainView: 1 }, projectionValues: { workingDirectory: '/projected' } },
    },
  };
  const session = currentMainSession(sessions);
  assert.equal(session.id, 'main');
  assert.equal(workspaceDirectoryOf(session, { items: [] }), '/projected');
  assert.equal(workspaceDirectoryOf({ id: 'main', cwd: '/fallback', projectionValues: {} }, { items: [] }), '/fallback');
  assert.equal(workspaceDirectoryOf({ id: 'main', projectionValues: {} }, {
    items: [{ workspaceId: 'w', sessionIds: ['main'], path: '/workspace' }],
  }), '/workspace');
  assert.equal(workspaceDirectoryOf(null, { items: [] }), null);
});

test('a subagent or side session in the main view resolves to its top-level ancestor workspace', () => {
  const sessions = {
    byId: {
      root: {
        id: 'root', cwd: 'D:\\Work', retainedBy: {}, projectionValues: { workingDirectory: 'D:\\Work\\project' },
      },
      child: {
        id: 'child', parentId: 'root', origin: 'subagent', retainedBy: { mainView: 1 },
        projectionValues: {},
      },
      side: {
        id: 'side', parentId: 'child', origin: 'side', retainedBy: {},
        projectionValues: {},
      },
    },
  };
  assert.equal(currentMainSession(sessions).id, 'root');
  assert.equal(workspaceDirectoryOf(currentMainSession(sessions), { items: [] }), 'D:\\Work\\project');
  sessions.byId.root.retainedBy = {};
  sessions.byId.child.retainedBy = {};
  sessions.byId.side.retainedBy = { mainView: 1 };
  assert.equal(currentMainSession(sessions).id, 'root');
  delete sessions.byId.root;
  assert.equal(currentMainSession(sessions).id, 'child', 'a missing ancestor stops at the last available row');
});

test('disk text parsing accepts raw and wrapped single maps but rejects libraries', () => {
  const map = createMap({ title: 'Disk map', rootText: 'Root' });
  assert.equal(parseSingleMapText(JSON.stringify(map)).title, 'Disk map');
  assert.equal(parseSingleMapText(JSON.stringify({ format: 'dsh-mindmap', version: 1, map })).title, 'Disk map');
  assert.equal(parseSingleMapText(JSON.stringify({ version: 1, maps: [map, createMap()] })), null);
  assert.equal(parseSingleMapText('{broken'), null);
  assert.equal(fileErrorText({ code: 'not-found' }, key => key), 'fileError.notFound');
  assert.equal(fileErrorText({ code: 'something-else' }, key => key), 'fileError.generic');
});

test('new maps are created under the workspace, bound, and edited maps write back to the same file', async () => {
  const map = createMap({ title: 'Plan', rootText: 'Root' });
  const envelope = setup({ version: 1, maps: [map], currentMapId: map.id, workspaceDir: '/work' });
  const { api, sync, statuses } = envelope;
  try {
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => api.count('create') === 1 && envelope.library.maps[0].file, 'initial file creation');
    let filePath = envelope.library.maps[0].file.path;
    assert.match(filePath, /^\/work\/mindmaps\/map-1\.mindmap\.json$/);
    await waitFor(() => statuses[map.id]?.state === 'saved', 'saved status');
    assert.equal(JSON.parse(api.files.get(filePath).text).title, 'Plan');
    assert.equal(api.count('write'), 0);

    const edited = structuredClone(envelope.library.maps[0]);
    edited.title = 'Plan revised';
    setNodeText(edited, edited.rootId, 'Changed on the canvas');
    envelope.setLibrary({ ...envelope.library, maps: [edited] });
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => api.count('write') === 1 && statuses[map.id]?.state === 'saved', 'first write');
    const onDisk = JSON.parse(api.files.get(filePath).text);
    assert.equal(onDisk.title, 'Plan revised');
    assert.equal(onDisk.nodes[edited.rootId].text, 'Changed on the canvas');
    assert.equal(onDisk.file, undefined);

    // Viewport-only changes stay local and do not cause another disk write.
    const viewed = { ...envelope.library.maps[0], view: { x: 3, y: 4, zoom: 0.9 } };
    envelope.setLibrary({ ...envelope.library, maps: [viewed] });
    sync.update(envelope.library, '/work');
    sync.kick();
    await delay(150);
    assert.equal(api.count('write'), 1);
  } finally {
    sync.dispose();
  }
});

test('file-bound maps hydrate from disk on startup and do not overwrite silently', async () => {
  const cached = createMap({ title: 'Cached title', rootText: 'Cached root' });
  const disk = createMap({ title: 'Disk title', rootText: 'Disk root' });
  disk.id = cached.id;
  addChild(disk, disk.rootId, 'Opened from disk');
  const filePath = 'C:/external/plan.mindmap.json';
  const cachedBound = { ...cached, file: { path: filePath } };
  const envelope = setup({ version: 1, maps: [cachedBound], currentMapId: cached.id });
  envelope.api.seed(filePath, disk);
  const { api, sync, statuses } = envelope;
  try {
    sync.update(envelope.library, null);
    sync.kick();
    await waitFor(() => envelope.library.maps[0].title === 'Disk title' && statuses[cached.id]?.state === 'saved', 'disk hydration');
    assert.equal(api.count('read'), 1);
    assert.equal(api.count('write'), 0);
    assert.equal(api.count('create'), 0);
    assert.equal(envelope.library.maps[0].rootId, disk.rootId);
    assert.equal(envelope.library.maps[0].file.path, filePath);
    assert.equal(envelope.library.maps[0].nodes[disk.rootId].children.length, 1);
    await delay(180);
    assert.equal(api.count('write'), 0, 'hydration itself is not an edit');
  } finally {
    sync.dispose();
  }
});

test('a failed read keeps local edits, and the next pass saves them instead of replacing them', async () => {
  const local = createMap({ title: 'Cached local', rootText: 'Root' });
  const filePath = 'C:/work/mindmaps/cached.mindmap.json';
  local.file = { path: filePath, snapshot: fileFingerprint(local) };
  const envelope = setup({ version: 1, maps: [local], currentMapId: local.id });
  const { api, sync, statuses } = envelope;
  api.seed(filePath, local);
  api.failRead = new FileApiError('offline', { code: 'network' });
  try {
    sync.update(envelope.library, null);
    sync.kick();
    await waitFor(() => statuses[local.id]?.state === 'error', 'failed initial read');
    assert.equal(api.count('read'), 1);
    assert.equal(api.count('write'), 0);

    const edited = structuredClone(envelope.library.maps[0]);
    edited.title = 'Edited while the read failed';
    setNodeText(edited, edited.rootId, 'Local edits stay');
    envelope.setLibrary({ ...envelope.library, maps: [edited] });
    api.failRead = null;
    sync.update(envelope.library, null);
    await waitFor(() => statuses[local.id]?.state === 'saved' && api.count('write') === 1, 'the dirty cached map to be written');
    assert.equal(api.count('read'), 1, 'retry saved local edits without hydrating over them');
    const onDisk = JSON.parse(api.files.get(filePath).text);
    assert.equal(onDisk.title, 'Edited while the read failed');
    assert.equal(onDisk.nodes[edited.rootId].text, 'Local edits stay');
    assert.equal(envelope.library.maps[0].file.snapshot, fileFingerprint(edited));
  } finally {
    sync.dispose();
  }
});

test('a dirty cached map is written on reload instead of replaced by older disk content', async () => {
  const olderDisk = createMap({ title: 'Older disk copy', rootText: 'Root' });
  const cached = structuredClone(olderDisk);
  cached.title = 'Offline edit from the cache';
  const filePath = 'C:/external/offline.mindmap.json';
  cached.file = { path: filePath, snapshot: fileFingerprint(olderDisk) };
  const envelope = setup({ version: 1, maps: [cached], currentMapId: cached.id });
  const { api, sync, statuses } = envelope;
  api.seed(filePath, olderDisk);
  try {
    sync.update(envelope.library, null);
    sync.kick();
    await waitFor(() => statuses[cached.id]?.state === 'saved' && api.count('write') === 1, 'the dirty cache to be saved');
    assert.equal(api.count('read'), 0, 'a clean-read baseline is not needed before safely writing local edits');
    assert.equal(JSON.parse(api.files.get(filePath).text).title, 'Offline edit from the cache');
    assert.equal(envelope.library.maps[0].title, 'Offline edit from the cache');
    assert.equal(envelope.library.maps[0].file.snapshot, fileFingerprint(envelope.library.maps[0]));
  } finally {
    sync.dispose();
  }
});

test('the debounce window already reports saving, and a successful write persists the new baseline', async () => {
  const map = createMap({ title: 'Status', rootText: 'Root' });
  const envelope = setup({ version: 1, maps: [map], currentMapId: map.id });
  const { api, sync, statuses } = envelope;
  try {
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => statuses[map.id]?.state === 'saved' && envelope.library.maps[0].file, 'initial save');
    await delay(30);
    const edited = structuredClone(envelope.library.maps[0]);
    setNodeText(edited, edited.rootId, 'Changed in memory');
    envelope.setLibrary({ ...envelope.library, maps: [edited] });
    sync.update(envelope.library, '/work'); // starts the 350 ms timer, no kick
    assert.equal(statuses[map.id]?.state, 'saving', 'status is saving before the debounce expires');
    await waitFor(() => api.count('write') === 1 && statuses[map.id]?.state === 'saved', 'the debounced write');
    assert.equal(envelope.library.maps[0].file.snapshot, fileFingerprint(edited));
    assert.equal(JSON.parse(api.files.get(envelope.library.maps[0].file.path).text).nodes[edited.rootId].text, 'Changed in memory');
  } finally {
    sync.dispose();
  }
});

test('removed maps lose cached file bindings, so reusing the id later creates a separate file', async () => {
  const original = createMap({ title: 'Original map', rootText: 'Root' });
  const envelope = setup({ version: 1, maps: [original], currentMapId: original.id });
  const { api, sync, statuses } = envelope;
  try {
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => statuses[original.id]?.state === 'saved' && envelope.library.maps[0].file, 'initial save');
    const originalPath = envelope.library.maps[0].file.path;

    const empty = { version: 1, maps: [], currentMapId: null };
    envelope.setLibrary(empty);
    sync.update(empty, '/work');
    sync.kick();
    await waitFor(() => sync.paths.size === 0 && sync.lastSaved.size === 0, 'the bindings to be pruned');

    const replacement = createMap({ title: 'Fresh import copy', rootText: 'New root' });
    replacement.id = original.id;
    envelope.setLibrary({ version: 1, maps: [replacement], currentMapId: replacement.id });
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => api.count('create') === 2 && statuses[replacement.id]?.state === 'saved', 'the replacement file to be created');
    assert.equal(api.count('write'), 0, 'the old file is never written through the stale cache');
    assert.equal(JSON.parse(api.files.get(originalPath).text).title, 'Original map');
    const newPath = envelope.library.maps[0].file.path;
    assert.notEqual(newPath, originalPath);
    assert.equal(JSON.parse(api.files.get(newPath).text).title, 'Fresh import copy');
  } finally {
    sync.dispose();
  }
});

test('disposing flushes an edit still inside the debounce window so closing the panel cannot lose it', async () => {
  const map = createMap({ title: 'Quick close', rootText: 'Root' });
  const envelope = setup({ version: 1, maps: [map], currentMapId: map.id });
  const { api, sync, statuses } = envelope;
  try {
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => statuses[map.id]?.state === 'saved' && envelope.library.maps[0].file, 'initial save');
    const filePath = envelope.library.maps[0].file.path;

    const edited = structuredClone(envelope.library.maps[0]);
    setNodeText(edited, edited.rootId, 'Edited just before closing');
    envelope.setLibrary({ ...envelope.library, maps: [edited] });
    sync.update(envelope.library, '/work');
    sync.dispose(); // called while the 350 ms debounce timer is still pending
    await waitFor(() => api.count('write') === 1, 'the final write after disposal');
    assert.equal(JSON.parse(api.files.get(filePath).text).nodes[edited.rootId].text, 'Edited just before closing');

    sync.update({ ...envelope.library, maps: [edited] }, '/work');
    await delay(80);
    assert.equal(api.count('write'), 1, 'a disposed synchronizer ignores later updates');
  } finally {
    sync.dispose();
  }
});

test('disposing during an in-flight pass runs one final pass with the latest edits', async () => {
  const map = createMap({ title: 'In flight', rootText: 'Root' });
  const envelope = setup({ version: 1, maps: [map], currentMapId: map.id });
  const { api, sync, statuses } = envelope;
  try {
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => statuses[map.id]?.state === 'saved' && envelope.library.maps[0].file, 'initial save');
    const filePath = envelope.library.maps[0].file.path;

    api.writeDelayMs = 150;
    const first = structuredClone(envelope.library.maps[0]);
    setNodeText(first, first.rootId, 'First queued edit');
    envelope.setLibrary({ ...envelope.library, maps: [first] });
    sync.update(envelope.library, '/work');
    sync.kick();
    // The fake API holds the first write open, so the second edit arrives
    // while the pass is genuinely in flight.
    await waitFor(() => api.count('write') >= 1, 'write to begin');
    const second = structuredClone(envelope.library.maps[0]);
    setNodeText(second, second.rootId, 'Last instant edit');
    envelope.setLibrary({ ...envelope.library, maps: [second] });
    sync.update(envelope.library, '/work');
    sync.dispose();
    await waitFor(() => {
      const file = api.files.get(filePath);
      return file && JSON.parse(file.text).nodes[second.rootId].text === 'Last instant edit';
    }, 'the final pass');
    assert.equal(api.count('write'), 2, 'exactly one additional pass runs after the in-flight write');
  } finally {
    sync.dispose();
  }
});

test('errors are reported once, keep the local cache, and recover on a later successful save', async () => {
  const map = createMap({ title: 'Fragile', rootText: 'Root' });
  const envelope = setup({ version: 1, maps: [map], currentMapId: map.id });
  const { api, notices, sync, statuses } = envelope;
  try {
    api.failCreate = new FileApiError('disk full', { code: 'disk-full', status: 507 });
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => statuses[map.id]?.state === 'error', 'creation error');
    assert.equal(notices.length, 1);
    assert.equal(notices[0].key, 'notice.fileCreateFailed');
    assert.equal(notices[0].params.reason, 'fileError.diskFull');
    assert.equal(statuses[map.id].message, 'fileError.diskFull');
    assert.equal(envelope.library.maps[0].file, undefined, 'the cached map stays usable without a bound file');

    const edited = structuredClone(map);
    edited.title = 'Fragile edited';
    envelope.setLibrary({ ...envelope.library, maps: [edited] });
    sync.update(envelope.library, '/work');
    sync.kick();
    await delay(120);
    assert.equal(notices.length, 1, 'the same persistent failure is not toasted repeatedly');

    api.failCreate = null;
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => envelope.library.maps[0].file && statuses[map.id]?.state === 'saved', 'creation retry');
    const filePath = envelope.library.maps[0].file.path;

    api.failWrite = new FileApiError('permission denied', { code: 'permission-denied', status: 403 });
    const edited2 = structuredClone(envelope.library.maps[0]);
    setNodeText(edited2, edited2.rootId, 'Needs saving');
    envelope.setLibrary({ ...envelope.library, maps: [edited2] });
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => notices.length === 2 && statuses[map.id]?.state === 'error', 'write error');
    assert.equal(notices[1].key, 'notice.fileSaveFailed');
    assert.equal(notices[1].params.reason, 'fileError.permission');
    assert.equal(JSON.parse(api.files.get(filePath).text).nodes[edited2.rootId].text, 'Root', 'the failed write left the file intact');

    api.failWrite = null;
    sync.update(envelope.library, '/work');
    sync.kick();
    await waitFor(() => statuses[map.id]?.state === 'saved', 'write recovery');
    assert.equal(JSON.parse(api.files.get(filePath).text).nodes[edited2.rootId].text, 'Needs saving');
  } finally {
    sync.dispose();
  }
});
