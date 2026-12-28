import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addChild, createBoundary, createMap, createRelation, createSummary, statsOf,
} from '../src/model.js';
import {
  STORAGE_KEY, createInitialState, currentMapOf, normalizeImportedMaps, normalizeLibrary, normalizeMap, readStoredLibrary,
  reducer, stateForLibrary,
} from '../src/state.js';
import { createTemplate } from '../src/templates.js';

const t = key => key;

function sample() {
  const map = createMap({ title: 'Test map', rootText: 'Root' });
  const a = addChild(map, map.rootId, 'A');
  const b = addChild(map, map.rootId, 'B');
  const a1 = addChild(map, a, 'A1');
  const a2 = addChild(map, a, 'A2');
  const a3 = addChild(map, a, 'A3');
  return { map, root: map.rootId, a, b, a1, a2, a3 };
}

function start(extraMaps = []) {
  const { map, ...ids } = sample();
  const maps = [map, ...extraMaps];
  const state = stateForLibrary({ version: 1, maps, currentMapId: map.id });
  return { ...ids, map, state };
}

function select(state, id, additive = false) {
  return reducer(state, { type: 'SELECT', kind: 'topic', id, additive });
}

test('initial state seeds a welcome map and selects its root', () => {
  const state = createInitialState(t);
  const map = currentMapOf(state);
  assert.ok(map);
  assert.equal(map.title, 'template.welcome.title');
  assert.deepEqual(state.selection, { kind: 'topic', id: map.rootId });
  assert.equal(state.undo.length, 0);
  assert.ok(Object.keys(map.nodes).length > 5);
  assert.ok(Object.keys(map.boundaries).length >= 1);
  assert.ok(Object.keys(map.relations).length >= 1);
  assert.equal(state.notice, null);
  const failed = createInitialState(t, { failed: true });
  assert.equal(failed.notice.key, 'notice.restoreFailed');
  assert.equal(failed.notice.tone, 'error');
});

test('templates carry their structure, theme and content', () => {
  for (const id of ['blank', 'project', 'weekly', 'decision', 'welcome']) {
    const map = createTemplate(id, t);
    assert.ok(map.id && map.rootId && map.nodes[map.rootId]);
    assert.ok(['balanced', 'free', 'right', 'left'].includes(map.structure));
    assert.ok(statsOf(map).topics >= 1);
  }
  const blank = createTemplate('blank', t);
  assert.equal(blank.nodes[blank.rootId].text, 'template.blank.root');
  assert.equal(createTemplate('project', t).structure, 'balanced');
  assert.equal(createTemplate('decision', t).theme, 'forest');
});

test('selecting, adding a child, editing and committing create one undo entry', () => {
  let { state } = start();
  const ids = sample();
  state = stateForLibrary({ version: 1, maps: [ids.map], currentMapId: ids.map.id });
  // Use the state's own ids, not a second sample.
  const map = currentMapOf(state);
  const root = map.nodes[map.rootId];
  const a = root.children[0];
  state = select(state, a);
  assert.deepEqual(state.selection, { kind: 'topic', id: a });
  state = reducer(state, { type: 'ADD_CHILD', label: 'New topic' });
  const created = state.selection.id;
  assert.equal(state.editing.kind, 'topic');
  assert.equal(state.editing.id, created);
  assert.equal(state.undo.length, 1);
  state = reducer(state, { type: 'EDIT_CHANGE', draft: 'Branch idea' });
  assert.equal(state.editing.draft, 'Branch idea');
  state = reducer(state, { type: 'EDIT_COMMIT' });
  assert.equal(state.editing, null);
  assert.equal(currentMapOf(state).nodes[created].text, 'Branch idea');
  assert.equal(state.undo.length, 2);
  state = reducer(state, { type: 'UNDO' });
  assert.equal(currentMapOf(state).nodes[created].text, 'New topic');
  assert.equal(state.redo.length, 1);
  state = reducer(state, { type: 'REDO' });
  assert.equal(currentMapOf(state).nodes[created].text, 'Branch idea');
});

test('keyboard selection extension adds siblings without toggling previous ones', () => {
  let { state, a1, a2, a3, root } = start();
  state = select(state, a1);
  state = reducer(state, { type: 'SELECT_EXTEND', id: a2 });
  state = reducer(state, { type: 'SELECT_EXTEND', id: a3 });
  assert.equal(state.selection.id, a3);
  assert.deepEqual(state.multi, [a1, a2, a3]);
  state = reducer(state, { type: 'SELECT_EXTEND', id: root });
  assert.equal(state.selection.id, root);
  assert.deepEqual(state.multi, [root]);
});

test('a no-op edit still closes the inline editor without adding history', () => {
  let { state, a } = start();
  state = select(state, a);
  state = reducer(state, { type: 'EDIT_BEGIN', kind: 'topic', id: a });
  const undo = state.undo.length;
  state = reducer(state, { type: 'EDIT_COMMIT' });
  assert.equal(state.editing, null);
  assert.equal(state.undo.length, undo);
  state = reducer(state, { type: 'EDIT_BEGIN', kind: 'topic', id: a });
  state = reducer(state, { type: 'EDIT_CANCEL' });
  assert.equal(state.editing, null);
  assert.deepEqual(state.selection, { kind: 'topic', id: a });
});

test('Tab while editing commits text and starts a new child in one undo step', () => {
  let { state, a } = start();
  state = select(state, a);
  state = reducer(state, { type: 'EDIT_BEGIN', kind: 'topic', id: a });
  state = reducer(state, { type: 'EDIT_CHANGE', draft: 'Renamed' });
  const undoBefore = state.undo.length;
  state = reducer(state, { type: 'EDIT_TAB', label: 'Child' });
  const newId = state.editing.id;
  const map = currentMapOf(state);
  assert.equal(map.nodes[a].text, 'Renamed');
  assert.equal(map.nodes[newId].parentId, a);
  assert.equal(map.nodes[newId].text, 'Child');
  assert.equal(state.selection.id, newId);
  assert.equal(state.undo.length, undoBefore + 1);
  assert.equal(map.nodes[newId].text, 'Child');
});

test('summary creation uses ctrl-click siblings and selects the new summary', () => {
  let { state, a1, a2 } = start();
  state = select(state, a1);
  state = select(state, a2, true);
  assert.deepEqual(state.multi, [a1, a2]);
  assert.equal(state.selection.id, a2);
  const before = Object.keys(currentMapOf(state).nodes).length;
  state = reducer(state, { type: 'CREATE_SUMMARY', label: 'Summary' });
  const map = currentMapOf(state);
  assert.ok(state.editing);
  assert.equal(state.editing.kind, 'topic');
  assert.equal(state.editing.id, state.selection.id);
  assert.equal(Object.keys(map.nodes).length, before + 1);
  assert.equal(map.nodes[state.selection.id].summaryOf.length, 2);
  assert.equal(state.multi.length, 0);
  state = reducer(state, { type: 'EDIT_CHANGE', draft: 'Grouped' });
  state = reducer(state, { type: 'EDIT_COMMIT' });
  assert.equal(currentMapOf(state).nodes[state.selection.id].text, 'Grouped');
  state = reducer(state, { type: 'CREATE_SUMMARY', label: 'Again' });
  assert.equal(state.notice.key, 'notice.rangeInvalid');
});

test('boundary and relationship creation validate their ranges', () => {
  let { state, a1, a2, b } = start();
  state = select(state, a1);
  state = select(state, a2, true);
  state = reducer(state, { type: 'CREATE_BOUNDARY', title: 'Frame' });
  assert.equal(state.selection.kind, 'boundary');
  assert.equal(state.editing.kind, 'boundary');
  assert.equal(Object.keys(currentMapOf(state).boundaries).length, 1);
  state = reducer(state, { type: 'EDIT_CHANGE', draft: 'Frame 2' });
  state = reducer(state, { type: 'EDIT_COMMIT' });
  assert.equal(Object.values(currentMapOf(state).boundaries)[0].title, 'Frame 2');

  state = select(state, b);
  state = reducer(state, { type: 'RELATE_START' });
  state = reducer(state, { type: 'RELATE_TO', targetId: a1, label: 'leads to' });
  assert.equal(state.selection.kind, 'relation');
  assert.equal(state.editing.kind, 'relation');
  assert.equal(Object.keys(currentMapOf(state).relations).length, 1);
  state = reducer(state, { type: 'EDIT_COMMIT' });
  assert.equal(Object.values(currentMapOf(state).relations)[0].label, 'leads to');
  state = select(state, b);
  state = reducer(state, { type: 'RELATE_START' });
  assert.equal(state.relatingFrom, b);
  state = reducer(state, { type: 'RELATE_TO', targetId: b, label: 'self' });
  assert.equal(state.notice.key, 'notice.relationInvalid');
  state = select(state, b);
  state = reducer(state, { type: 'RELATE_START' });
  state = reducer(state, { type: 'RELATE_TO', targetId: a1, label: 'leads to' });
  assert.equal(state.notice.key, 'notice.relationExists');
  state = reducer(state, { type: 'ESC_RELATE' });
  assert.equal(state.relatingFrom, null);
});

test('delete works on multi-selected topics and cleans decorations', () => {
  let { state, a1, a2, a3, b } = start();
  const map = currentMapOf(state);
  createSummary(map, [a1, a2], 'S');
  createBoundary(map, [a1, a2, a3], 'F');
  createRelation(map, b, a2, 'R');
  state = stateForLibrary(state.library);
  state = select(state, a1);
  state = select(state, a2, true);
  state = reducer(state, { type: 'DELETE_SELECTION' });
  const next = currentMapOf(state);
  assert.equal(next.nodes[a1], undefined);
  assert.equal(next.nodes[a2], undefined);
  assert.equal(next.nodes[a3] !== undefined, true);
  assert.equal(Object.values(next.nodes).some(n => n.summaryOf), false);
  assert.deepEqual(Object.values(next.boundaries)[0].covers, [a3]);
  assert.equal(Object.keys(next.relations).length, 0);
  assert.equal(state.selection.kind, 'topic');
  assert.equal(state.editing, null);
});

test('root deletion is refused and closing actions report clear errors', () => {
  let { state, a, root } = start();
  state = select(state, root);
  state = reducer(state, { type: 'DELETE_SELECTION' });
  assert.equal(state.notice.key, 'notice.rootDelete');
  assert.equal(currentMapOf(state).nodes[root] !== undefined, true);
  state = select(state, a);
  state = reducer(state, { type: 'DUPLICATE_SELECTION' });
  assert.equal(state.editing, null);
  assert.equal(state.undo.length, 1);
  state = select(state, root);
  state = reducer(state, { type: 'DUPLICATE_SELECTION', copySuffix: 'copy' });
  assert.equal(state.library.maps.length, 2);
  assert.equal(currentMapOf(state).title, 'Test map copy');
});

test('fold, highlight, movement and level changes use history and protect the root', () => {
  let { state, a, a1, root } = start();
  state = select(state, a);
  state = reducer(state, { type: 'TOGGLE_FOLD' });
  assert.equal(currentMapOf(state).nodes[a].folded, true);
  state = reducer(state, { type: 'TOGGLE_FOLD_NODE', id: a });
  assert.equal(currentMapOf(state).nodes[a].folded, false);
  state = reducer(state, { type: 'TOGGLE_HIGHLIGHT' });
  assert.equal(currentMapOf(state).nodes[a].highlighted, true);
  state = select(state, root);
  state = reducer(state, { type: 'TOGGLE_HIGHLIGHT' });
  assert.equal(state.notice.key, 'notice.highlightUnsupported');
  state = reducer(state, { type: 'MOVE_SELECTION', up: true });
  assert.equal(state.notice.key, 'notice.cannotMove');
  state = select(state, a1);
  state = reducer(state, { type: 'CHANGE_LEVEL', direction: 'left' });
  assert.equal(currentMapOf(state).nodes[a1].parentId, root);
  state = reducer(state, { type: 'CHANGE_LEVEL', direction: 'right' });
  assert.equal(currentMapOf(state).nodes[a1].parentId, a);
  state = select(state, root);
  state = reducer(state, { type: 'CHANGE_LEVEL', direction: 'left' });
  assert.equal(state.notice.key, 'notice.cannotChangeLevel');
  state = select(state, a);
  state = select(state, a1, true);
  state = reducer(state, { type: 'TOGGLE_HIGHLIGHT' });
  assert.equal(currentMapOf(state).nodes[a].highlighted, true);
  assert.equal(currentMapOf(state).nodes[a1].highlighted, true);
  state = reducer(state, { type: 'TOGGLE_HIGHLIGHT' });
  assert.equal(currentMapOf(state).nodes[a].highlighted, false);
  assert.equal(currentMapOf(state).nodes[a1].highlighted, false);
});

test('drop actions commit once and select the dropped topic', () => {
  let { state, a, b, a1 } = start();
  state = select(state, a);
  state = reducer(state, { type: 'DROP', nodeId: b, target: { type: 'onto', id: a } });
  assert.equal(currentMapOf(state).nodes[b].parentId, a);
  assert.equal(state.selection.id, b);
  const undo = state.undo.length;
  state = reducer(state, { type: 'DROP', nodeId: b, target: { type: 'onto', id: b } });
  assert.equal(state.undo.length, undo);
  assert.equal(state.notice.key, 'notice.cannotDrop');
  state = reducer(state, { type: 'DROP', nodeId: a1, target: { type: 'offset', dx: 4, dy: 8 } });
  assert.deepEqual(currentMapOf(state).nodes[a1].offset, { x: 4, y: 8 });
});

test('inspector-style field actions update text, notes, callouts, titles and labels', () => {
  let { state, a, a1, b } = start();
  state = reducer(state, { type: 'SET_NODE_TEXT', id: a, text: '  Renamed  ' });
  assert.equal(currentMapOf(state).nodes[a].text, 'Renamed');
  state = reducer(state, { type: 'SET_NOTE', id: a, note: '# Note' });
  assert.equal(currentMapOf(state).nodes[a].note, '# Note');
  state = reducer(state, { type: 'SET_CALLOUT', id: a, callout: 'Bubble' });
  assert.equal(currentMapOf(state).nodes[a].callout, 'Bubble');
  state = reducer(state, { type: 'ADD_CALLOUT', label: 'Callout' });
  assert.equal(currentMapOf(state).nodes[currentMapOf(state).rootId].callout, 'Callout');
  assert.equal(state.editing.kind, 'callout');
  state = reducer(state, { type: 'EDIT_CANCEL' });
  state = select(state, a);
  state = reducer(state, { type: 'SET_CALLOUT', id: a, callout: '' });
  assert.equal(currentMapOf(state).nodes[a].callout, '');
  state = reducer(state, { type: 'ADD_CALLOUT', label: 'Default' });
  assert.equal(state.editing.kind, 'callout');
  assert.equal(currentMapOf(state).nodes[a].callout, 'Default');
  state = reducer(state, { type: 'EDIT_COMMIT' });
  state = reducer(state, { type: 'SET_MAP_TITLE', title: '' });
  assert.equal(currentMapOf(state).title, '');
  state = select(state, a1);
  state = reducer(state, { type: 'CREATE_BOUNDARY', title: 'Frame' });
  const createdBoundaryId = Object.keys(currentMapOf(state).boundaries)[0];
  state = reducer(state, { type: 'EDIT_CANCEL' });
  state = reducer(state, { type: 'SET_BOUNDARY_TITLE', id: createdBoundaryId, title: 'Other' });
  assert.equal(currentMapOf(state).boundaries[createdBoundaryId].title, 'Other');
  const rel = createRelation(currentMapOf(state), a1, b, 'R');
  state = reducer(state, { type: 'SET_RELATION_LABEL', id: rel.id, label: 'Link' });
  assert.equal(currentMapOf(state).relations[rel.id].label, 'Link');
});

test('map settings alter structure, theme, alignment and reset layout', () => {
  let { state, a1, a3 } = start();
  const mainId = currentMapOf(state).nodes[currentMapOf(state).rootId].children[1];
  state = reducer(state, { type: 'SET_STRUCTURE', structure: 'free' });
  assert.equal(currentMapOf(state).structure, 'free');
  assert.ok(currentMapOf(state).nodes[mainId].side);
  assert.ok(a3);
  state = reducer(state, { type: 'SET_STRUCTURE', structure: 'bogus' });
  assert.equal(currentMapOf(state).structure, 'free');
  state = reducer(state, { type: 'SET_THEME', theme: 'ocean' });
  assert.equal(currentMapOf(state).theme, 'ocean');
  state = reducer(state, { type: 'SET_AUTO_ALIGN', value: false });
  assert.equal(currentMapOf(state).autoAlign, false);
  state = reducer(state, { type: 'DROP', nodeId: a1, target: { type: 'offset', dx: 10, dy: 10 } });
  state = reducer(state, { type: 'TOGGLE_FOLD_NODE', id: a1 });
  state = reducer(state, { type: 'RESET_LAYOUT' });
  const map = currentMapOf(state);
  assert.equal(map.autoAlign, true);
  assert.deepEqual(map.nodes[a1].offset, { x: 0, y: 0 });
  assert.equal(state.notice.key, 'notice.layoutReset');
});

test('viewport persistence does not create history or touch updatedAt', () => {
  let { state } = start();
  const before = currentMapOf(state);
  state = reducer(state, { type: 'SET_VIEW', view: { x: 12, y: 34, zoom: 1.2 } });
  const after = currentMapOf(state);
  assert.deepEqual(after.view, { x: 12, y: 34, zoom: 1.2 });
  assert.equal(after.updatedAt, before.updatedAt);
  assert.equal(state.undo.length, 0);
  state = reducer(state, { type: 'SET_NODE_TEXT', id: before.rootId, text: 'Changed' });
  state = reducer(state, { type: 'UNDO' });
  assert.deepEqual(currentMapOf(state).view, { x: 12, y: 34, zoom: 1.2 });
});

test('undo and redo are bounded and reset when switching maps', () => {
  let { state, a } = start();
  const originalId = state.library.currentMapId;
  for (let i = 0; i < 90; i++) state = reducer(state, { type: 'SET_NODE_TEXT', id: a, text: `v${i}` });
  assert.equal(state.undo.length, 80);
  assert.equal(currentMapOf(state).nodes[a].text, 'v89');
  state = reducer(state, { type: 'UNDO' });
  assert.equal(currentMapOf(state).nodes[a].text, 'v88');
  state = reducer(state, { type: 'REDO' });
  assert.equal(currentMapOf(state).nodes[a].text, 'v89');
  state = reducer(state, { type: 'ADD_MAP', map: createTemplate('blank', t) });
  assert.equal(state.undo.length, 0);
  state = reducer(state, { type: 'SWITCH_MAP', id: originalId });
  assert.equal(state.undo.length, 0);
  assert.equal(state.redo.length, 0);
});

test('map library actions add, switch, duplicate and protect the last map', () => {
  let { state } = start();
  assert.equal(state.library.maps.length, 1);
  state = reducer(state, { type: 'DELETE_MAP', id: state.library.currentMapId });
  assert.equal(state.notice.key, 'notice.lastMap');
  const extra = createTemplate('project', t);
  state = reducer(state, { type: 'ADD_MAP', map: extra });
  assert.equal(state.library.maps.length, 2);
  assert.equal(state.library.currentMapId, extra.id);
  assert.equal(state.selection.id, extra.rootId);
  const firstId = state.library.maps[0].id;
  state = reducer(state, { type: 'SWITCH_MAP', id: firstId });
  assert.equal(state.library.currentMapId, firstId);
  state = reducer(state, { type: 'DUPLICATE_MAP', id: extra.id, copySuffix: 'copy' });
  assert.equal(state.library.maps.length, 3);
  assert.equal(state.library.currentMapId, firstId);
  const beforeCurrent = state.library.currentMapId;
  state = reducer(state, { type: 'DUPLICATE_MAP', copySuffix: 'copy' });
  assert.equal(state.library.maps.length, 4);
  assert.notEqual(state.library.currentMapId, beforeCurrent);
  const dupCurrent = state.library.currentMapId;
  state = reducer(state, { type: 'DELETE_MAP', id: dupCurrent });
  assert.equal(state.library.maps.length, 3);
  state = reducer(state, { type: 'IMPORT_MAPS', maps: [extra] });
  assert.equal(state.library.maps.length, 4);
  assert.equal(state.notice.key, 'notice.mapsImported');
});

test('paste adds an outline under the selected topic and invalid fragments clear the editor', () => {
  let { state, a } = start();
  state = select(state, a);
  state = reducer(state, { type: 'PASTE_OUTLINE', items: [{ text: 'One', children: [{ text: 'Two', children: [] }] }] });
  const map = currentMapOf(state);
  assert.equal(map.nodes[map.nodes[a].children.at(-1)].text, 'One');
  assert.equal(state.selection.kind, 'topic');
  const before = Object.keys(map.nodes).length;
  state = reducer(state, { type: 'PASTE_OUTLINE', items: [] });
  assert.equal(state.notice.key, 'notice.pasteEmpty');
  assert.equal(Object.keys(currentMapOf(state).nodes).length, before);
});

test('map normalization repairs dangling references and keeps schema fields', () => {
  const map = createMap({ title: 'Raw', rootText: 'Root' });
  const a = addChild(map, map.rootId, 'A');
  const b = addChild(map, map.rootId, 'B');
  const c = addChild(map, map.rootId, 'C');
  const d = addChild(map, map.rootId, 'D');
  const e = addChild(map, a, 'E');
  createSummary(map, [e], 'S');
  createBoundary(map, [e], 'F');
  createRelation(map, a, b, 'R');

  const raw = JSON.parse(JSON.stringify(map));
  raw.nodes[map.rootId].children = [...raw.nodes[map.rootId].children, 'ghost'];
  raw.nodes[a].summaries = ['ghost-summary'];
  raw.boundaries.fake = { id: 'fake', parentId: map.rootId, title: 'Bad', covers: ['ghost'] };
  raw.relations.fake = { id: 'fake', from: a, to: 'ghost', label: 'bad' };
  raw.theme = 'not-a-theme';
  raw.structure = 'spiral';
  const normalized = normalizeMap(raw);
  assert.ok(normalized);
  assert.equal(normalized.theme, 'classic');
  assert.equal(normalized.structure, 'balanced');
  assert.equal(normalized.nodes[map.rootId].children.includes('ghost'), false);
  assert.equal(normalized.nodes[a].summaries.includes('ghost-summary'), false);
  assert.equal(normalized.boundaries.fake, undefined);
  assert.equal(normalized.relations.fake, undefined);
  assert.ok(normalized.nodes[c] && normalized.nodes[d]);
  assert.equal(normalizeMap({}), null);
  assert.equal(normalizeMap({ nodes: {}, rootId: 'x' }), null);
});

test('imported outline data and library shapes normalize and round-trip', () => {
  const a = createTemplate('weekly', t);
  const b = createTemplate('decision', t);
  b.id = a.id;
  const library = normalizeLibrary({ version: 1, currentMapId: 'missing', maps: [a, b, { junk: true }] });
  assert.equal(library.maps.length, 2);
  assert.notEqual(library.maps[0].id, library.maps[1].id);
  assert.equal(library.currentMapId, library.maps[0].id);
  assert.equal(normalizeLibrary({ maps: [] }), null);
  assert.equal(normalizeLibrary(null), null);
  const roundTrip = normalizeLibrary(JSON.parse(JSON.stringify(library)));
  assert.equal(roundTrip.maps.length, 2);
  assert.equal(roundTrip.maps[0].rootId, library.maps[0].rootId);
  assert.equal(statsOf(roundTrip.maps[0]).topics, statsOf(library.maps[0]).topics);
});

test('stored libraries load through a replaceable storage and report corruption', () => {
  const { state } = start();
  const raw = JSON.stringify(state.library);
  const fake = { getItem: key => key === STORAGE_KEY ? raw : null };
  const loaded = readStoredLibrary(fake);
  assert.equal(loaded.failed, false);
  assert.equal(loaded.library.maps.length, 1);
  assert.equal(loaded.library.currentMapId, state.library.currentMapId);
  assert.equal(readStoredLibrary({ getItem: () => null }).library, null);
  const corrupt = readStoredLibrary({ getItem: () => '{bad json' });
  assert.equal(corrupt.library, null);
  assert.equal(corrupt.failed, true);
  const empty = readStoredLibrary({ getItem: () => JSON.stringify({ version: 1, maps: [] }) });
  assert.equal(empty.library, null);
  assert.equal(empty.failed, true);
  const noStorage = readStoredLibrary({});
  assert.equal(noStorage.library, null);
  assert.equal(noStorage.failed, false);
});

test('an unknown import map is rejected with a user-facing notice', () => {
  let { state } = start();
  state = reducer(state, { type: 'ADD_MAP', map: { nonsense: true } });
  assert.equal(state.notice.key, 'notice.importFailed');
  state = reducer(state, { type: 'IMPORT_MAPS', maps: [{ nonsense: true }] });
  assert.equal(state.notice.key, 'notice.importFailed');
  let next = start().state;
  const prepared = normalizeImportedMaps([createTemplate('blank', t), { nonsense: true }]);
  assert.equal(prepared.maps.length, 1);
  assert.equal(prepared.skipped, 1);
  next = reducer(next, { type: 'IMPORT_MAPS', maps: prepared.maps, skipped: prepared.skipped });
  assert.equal(next.notice.key, 'notice.mapsImportedPartial');
  assert.deepEqual(next.notice.params, { count: 1, skipped: 1 });
});
