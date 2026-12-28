import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addChild, createMap, setNodeText } from '../src/model.js';
import {
  createInitialState, fileFingerprint, fingerprintSnapshot, mapForDisk, normalizeImportedMaps, normalizeMap,
  normalizeLibrary, reducer, snapshotForDisk, stateForLibrary,
} from '../src/state.js';

const t = key => key;

function sample() {
  const map = createMap({ title: 'Files', rootText: 'Root' });
  const a = addChild(map, map.rootId, 'A');
  const b = addChild(map, map.rootId, 'B');
  return { map, root: map.rootId, a, b };
}

function startBound() {
  const { map, ...ids } = sample();
  map.file = { path: '/workspace/mindmaps/files.mindmap.json', mtimeMs: 123 };
  const state = stateForLibrary({ version: 1, maps: [map], currentMapId: map.id });
  return { ...ids, map, state };
}

test('disk serialization removes runtime metadata and ignores view-only differences', () => {
  const { map, a } = sample();
  map.file = { path: '/work/a.mindmap.json' };
  map.view = { x: 10, y: 20, zoom: 1.1 };
  const clean = mapForDisk(map);
  assert.equal(clean.file, undefined);
  assert.equal(clean.view, undefined);
  assert.equal(clean.title, 'Files');
  assert.equal(normalizeMap(map).file.path, '/work/a.mindmap.json');
  const library = normalizeLibrary({ version: 1, maps: [map], currentMapId: map.id });
  assert.equal(library.maps[0].file.path, '/work/a.mindmap.json');

  const viewed = { ...map, view: { x: 99, y: 100, zoom: 0.4 } };
  const rebound = { ...map, file: { path: '/somewhere/else.json' } };
  assert.equal(snapshotForDisk(map), snapshotForDisk(viewed));
  assert.equal(snapshotForDisk(map), snapshotForDisk(rebound));
  const edited = structuredClone(map);
  setNodeText(edited, a, 'Changed');
  assert.notEqual(snapshotForDisk(map), snapshotForDisk(edited));
});

test('file baselines are stable fingerprints and survive cache normalization', () => {
  const { map, a } = sample();
  const baseline = fileFingerprint(map);
  assert.equal(baseline, fileFingerprint(structuredClone(map)));
  map.file = { path: '/work/a.mindmap.json', snapshot: baseline };
  map.view = { x: 1, y: 2, zoom: 1 };
  assert.equal(normalizeMap(map).file.snapshot, baseline);
  setNodeText(map, a, 'Changed');
  assert.notEqual(fileFingerprint(map), baseline);
  assert.equal(fingerprintSnapshot(snapshotForDisk(map)), fileFingerprint(map));
});

test('import normalization accepts wrapped maps and strips file and view metadata', () => {
  const { map } = sample();
  map.file = { path: '/from/another/machine.json' };
  map.view = { x: 1, y: 2, zoom: 1 };
  for (const source of [map, { format: 'dsh-mindmap', version: 1, map }]) {
    const prepared = normalizeImportedMaps(source);
    assert.equal(prepared.skipped, 0);
    assert.equal(prepared.maps.length, 1);
    assert.equal(prepared.maps[0].file, undefined);
    assert.equal(prepared.maps[0].view, undefined);
  }
  const library = normalizeImportedMaps({ version: 1, maps: [map, map] });
  assert.equal(library.maps.length, 2);
  assert.ok(library.maps.every(item => item.file === undefined));
});

test('ATTACH_FILE records a path without touching history or content', () => {
  let { state, map } = startBound();
  state = reducer(state, { type: 'SET_NODE_TEXT', id: map.rootId, text: 'Renamed' });
  const undoBefore = state.undo.length;
  const updatedAt = state.library.maps[0].updatedAt;
  const baseline = fileFingerprint(state.library.maps[0]);
  state = reducer(state, {
    type: 'ATTACH_FILE',
    mapId: map.id,
    file: { path: '/workspace/mindmaps/renamed.mindmap.json', mtimeMs: 55, snapshot: baseline },
  });
  assert.equal(state.library.maps[0].file.path, '/workspace/mindmaps/renamed.mindmap.json');
  assert.equal(state.library.maps[0].file.mtimeMs, 55);
  assert.equal(state.library.maps[0].file.snapshot, baseline);
  assert.equal(state.library.maps[0].updatedAt, updatedAt);
  assert.equal(state.undo.length, undoBefore);
  assert.equal(reducer(state, { type: 'ATTACH_FILE', mapId: 'missing', file: { path: '/x' } }), state);
});

test('HYDRATE_MAP applies disk content, keeps local view and file metadata, and clears current undo', () => {
  let { state, map, a } = startBound();
  state = reducer(state, { type: 'SET_VIEW', view: { x: 7, y: 8, zoom: 1.3 } });
  state = reducer(state, { type: 'SET_NODE_TEXT', id: a, text: 'Local unsaved change' });
  const disk = normalizedDisk(map.id, 'Loaded from disk');
  const child = addChild(disk, disk.rootId, 'Disk child');
  setNodeText(disk, disk.rootId, 'Disk root');
  state = reducer(state, {
    type: 'HYDRATE_MAP', mapId: map.id, content: disk,
    file: { path: '/workspace/mindmaps/files.mindmap.json', mtimeMs: 999 },
  });
  const hydrated = state.library.maps[0];
  assert.equal(hydrated.title, 'Loaded from disk');
  assert.equal(hydrated.id, map.id);
  assert.equal(hydrated.rootId, disk.rootId);
  assert.equal(hydrated.nodes[disk.rootId].text, 'Disk root');
  assert.equal(hydrated.nodes[child].parentId, disk.rootId);
  assert.deepEqual(hydrated.view, { x: 7, y: 8, zoom: 1.3 });
  assert.equal(hydrated.file.path, '/workspace/mindmaps/files.mindmap.json');
  assert.equal(hydrated.file.mtimeMs, 999);
  assert.equal(hydrated.file.snapshot, fileFingerprint(hydrated));
  assert.equal(state.undo.length, 0);
  assert.equal(state.redo.length, 0);
  assert.equal(state.selection.kind, 'topic');
  assert.ok(hydrated.nodes[state.selection.id]);
});

function normalizedDisk(id, title) {
  const map = createMap({ title, rootText: 'Root' });
  map.id = id;
  return map;
}

test('undo restores content but keeps the live bound file and view', () => {
  let { state, map, a } = startBound();
  state = reducer(state, { type: 'SET_VIEW', view: { x: 5, y: 6, zoom: 0.8 } });
  state = reducer(state, { type: 'SET_NODE_TEXT', id: a, text: 'Edited' });
  state = reducer(state, { type: 'UNDO' });
  const restored = state.library.maps[0];
  assert.equal(restored.nodes[a].text, 'A');
  assert.equal(restored.file.path, '/workspace/mindmaps/files.mindmap.json');
  assert.deepEqual(restored.view, { x: 5, y: 6, zoom: 0.8 });
});

test('IMPORT_FILE_MAP binds a single file and re-importing the same path replaces it in place', () => {
  let { state, map } = startBound();
  const imported = sample().map;
  imported.id = map.id; // collision with an existing library map must not duplicate it
  imported.title = 'Imported plan';
  state = reducer(state, {
    type: 'IMPORT_FILE_MAP', map: imported,
    path: 'C:\\Projects\\Plan.mindmap.json', mtimeMs: 42,
  });
  assert.equal(state.library.maps.length, 2);
  assert.equal(state.notice.key, 'notice.fileImported');
  assert.equal(state.library.currentMapId, state.library.maps[1].id);
  assert.notEqual(state.library.maps[1].id, map.id);
  assert.equal(state.library.maps[1].file.path, 'C:\\Projects\\Plan.mindmap.json');
  const firstId = state.library.maps[1].id;

  const replacement = structuredClone(imported);
  replacement.id = 'different-id';
  replacement.title = 'Plan reloaded';
  state = reducer(state, {
    type: 'IMPORT_FILE_MAP', map: replacement,
    path: 'c:/projects/plan.mindmap.json', mtimeMs: 77,
  });
  assert.equal(state.library.maps.length, 2);
  assert.equal(state.notice.key, 'notice.fileImportedExisting');
  assert.equal(state.library.currentMapId, firstId);
  const current = state.library.maps.find(item => item.id === firstId);
  assert.equal(current.title, 'Plan reloaded');
  assert.equal(current.file.path, 'c:/projects/plan.mindmap.json');
});

test('duplicating a bound map produces an unbound library copy for the disk sync to save separately', () => {
  let { state, map } = startBound();
  state = reducer(state, { type: 'DUPLICATE_MAP', copySuffix: 'copy' });
  assert.equal(state.library.maps.length, 2);
  const copy = state.library.maps.find(item => item.id === state.library.currentMapId);
  assert.notEqual(copy.id, map.id);
  assert.equal(copy.file, undefined);
  assert.equal(state.library.maps[0].file.path, '/workspace/mindmaps/files.mindmap.json');
});

test('library imports always get fresh ids, even when the old id could be reused after a delete', () => {
  let { state, map } = startBound();
  const other = sample().map;
  state = reducer(state, { type: 'ADD_MAP', map: other });
  state = reducer(state, { type: 'DELETE_MAP', id: map.id });
  assert.equal(state.library.maps.some(item => item.id === map.id), false);
  const imported = structuredClone(map);
  state = reducer(state, { type: 'IMPORT_MAPS', maps: [imported] });
  const copy = state.library.maps.find(item => item.id === state.library.currentMapId);
  assert.notEqual(copy.id, map.id);
  assert.equal(copy.file, undefined);
  assert.equal(state.library.maps.some(item => item.id === map.id), false);
});

test('UNC aliases of one imported file are matched case-insensitively', () => {
  let { state } = startBound();
  const first = sample().map;
  first.title = 'First UNC import';
  state = reducer(state, { type: 'IMPORT_FILE_MAP', map: first, path: '\\\\SERVER\\Share\\Plan.mindmap.json' });
  assert.equal(state.library.maps.length, 2);
  const replacement = sample().map;
  replacement.title = 'UNC reloaded';
  state = reducer(state, { type: 'IMPORT_FILE_MAP', map: replacement, path: '\\\\server\\share\\plan.mindmap.json' });
  assert.equal(state.library.maps.length, 2, 'the same UNC file replaces its entry instead of duplicating it');
  assert.equal(state.notice.key, 'notice.fileImportedExisting');
  assert.equal(state.library.maps.find(item => item.id === state.library.currentMapId).title, 'UNC reloaded');
});

test('new template maps and imported library maps begin unbound in a file-backed library', () => {
  let { state } = startBound();
  const template = createInitialState(t).library.maps[0];
  template.id = 'fresh-template';
  state = reducer(state, { type: 'ADD_MAP', map: template });
  assert.equal(state.library.maps.length, 2);
  assert.equal(state.library.maps[1].file, undefined);
});
