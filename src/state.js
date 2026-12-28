/** Reducer, undo history, browser persistence and library normalization for the mindmap workspace. */

import {
  addChild,
  addSibling,
  applyOutline,
  clone,
  computeSides,
  createBoundary,
  createRelation,
  createSummary,
  deleteSelection,
  demote,
  dropNode,
  duplicateNode,
  isSummary,
  moveBoundary,
  moveNode,
  newId,
  promote,
  removeNode,
  setCallout,
  setNodeText,
  setNote,
  structureOf,
  toggleFold,
  toggleHighlight,
} from './model.js';
import { THEME_IDS } from './themes.js';
import { createTemplate } from './templates.js';

export const STORAGE_KEY = 'dsh-mindmap:v1';
export const MAX_UNDO = 80;
let noticeSequence = 0;

function currentMap(state) {
  return state.library.maps.find(m => m.id === state.library.currentMapId) ?? state.library.maps[0];
}

function notify(state, key, params, tone = 'info') {
  return { ...state, notice: { id: ++noticeSequence, key, params, tone } };
}

export function createEmptyLibrary() {
  return { version: 1, maps: [], currentMapId: null };
}

/** Normalize a stored or imported map and drop references that would break the editor. */
export function normalizeMap(raw) {
  if (!raw || typeof raw !== 'object' || !raw.nodes || typeof raw.nodes !== 'object') return null;
  const rawNodes = raw.nodes;
  const rootId = typeof raw.rootId === 'string' && rawNodes[raw.rootId]?.parentId == null
    ? raw.rootId
    : Object.keys(rawNodes).find(id => rawNodes[id]?.parentId == null);
  if (!rootId || !rawNodes[rootId]) return null;

  const nodes = {};
  for (const [id, n] of Object.entries(rawNodes)) {
    if (!id || !n || typeof n !== 'object') continue;
    const node = {
      id,
      parentId: n.parentId ?? null,
      text: String(n.text ?? ''),
      note: String(n.note ?? ''),
      callout: String(n.callout ?? ''),
      folded: !!n.folded,
      highlighted: !!n.highlighted,
      children: Array.isArray(n.children) ? [...new Set(n.children.filter(c => typeof c === 'string'))] : [],
      summaries: Array.isArray(n.summaries) ? [...new Set(n.summaries.filter(c => typeof c === 'string'))] : [],
      offset: {
        x: Number.isFinite(n.offset?.x) ? n.offset.x : 0,
        y: Number.isFinite(n.offset?.y) ? n.offset.y : 0,
      },
    };
    if (Array.isArray(n.summaryOf)) node.summaryOf = [...new Set(n.summaryOf.filter(c => typeof c === 'string'))];
    if (n.side === 'L' || n.side === 'R') node.side = n.side;
    nodes[id] = node;
  }
  if (!nodes[rootId]) return null;
  nodes[rootId].parentId = null;
  delete nodes[rootId].summaryOf;

  for (const node of Object.values(nodes)) {
    node.children = node.children.filter(id => nodes[id] && !nodes[id].summaryOf);
    node.summaries = node.summaries.filter(id => nodes[id]?.summaryOf);
  }
  // Containers are authoritative for parent links.
  for (const node of Object.values(nodes)) {
    for (const cid of node.children) if (nodes[cid]) nodes[cid].parentId = node.id;
    for (const sid of node.summaries) {
      const s = nodes[sid];
      if (!s) continue;
      s.parentId = node.id;
      s.summaryOf = (s.summaryOf ?? []).filter(id => nodes[id] && nodes[id].parentId === node.id && !nodes[id].summaryOf);
    }
  }

  const boundaries = {};
  for (const [id, b] of Object.entries(raw.boundaries ?? {})) {
    if (!b || typeof b !== 'object' || !nodes[b.parentId]) continue;
    const covers = (Array.isArray(b.covers) ? b.covers : []).filter(c => nodes[c]?.parentId === b.parentId);
    if (!covers.length) continue;
    boundaries[id] = { id, parentId: b.parentId, title: String(b.title ?? ''), covers };
  }
  const relations = {};
  for (const [id, r] of Object.entries(raw.relations ?? {})) {
    if (!r || typeof r !== 'object' || !nodes[r.from] || !nodes[r.to]) continue;
    relations[id] = {
      id,
      from: r.from,
      to: r.to,
      label: String(r.label ?? ''),
      bend: Number.isFinite(r.bend) ? r.bend : 0.2,
    };
  }
  const map = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId('map'),
    version: 1,
    title: String(raw.title ?? 'Untitled map'),
    rootId,
    structure: ['balanced', 'free', 'right', 'left'].includes(raw.structure) ? raw.structure : 'balanced',
    theme: THEME_IDS.includes(raw.theme) ? raw.theme : 'classic',
    autoAlign: raw.autoAlign !== false,
    nodes,
    boundaries,
    relations,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };
  if (raw.view && Number.isFinite(raw.view.x) && Number.isFinite(raw.view.y) && Number.isFinite(raw.view.zoom)) {
    map.view = { x: raw.view.x, y: raw.view.y, zoom: Math.min(3, Math.max(0.1, raw.view.zoom)) };
  }
  if (raw.file && typeof raw.file === 'object' && typeof raw.file.path === 'string' && raw.file.path.trim()) {
    const file = { path: raw.file.path };
    if (Number.isFinite(raw.file.mtimeMs)) file.mtimeMs = raw.file.mtimeMs;
    if (Number.isFinite(raw.file.savedAt)) file.savedAt = raw.file.savedAt;
    if (typeof raw.file.snapshot === 'string' && raw.file.snapshot) file.snapshot = raw.file.snapshot;
    map.file = file;
  }
  // Summaries whose span disappeared would be invisible; remove them safely.
  for (const node of Object.values(nodes)) {
    if (node.summaryOf && !node.summaryOf.length && map.nodes[node.id]) removeNode(map, node.id);
  }
  return map;
}

/** Pure map content for disk files and portable exports; runtime metadata and view stay local. */
export function mapForDisk(map) {
  const clean = { ...map };
  delete clean.file;
  delete clean.view;
  return clean;
}

/** Stable comparison token for auto-save: ignores file path, viewport and in-memory normalization noise. */
export function snapshotForDisk(map) {
  const clean = mapForDisk(map);
  const normalized = normalizeMap(clean);
  return JSON.stringify(normalized ? mapForDisk(normalized) : clean);
}

/** Small stable fingerprint for an already-computed disk snapshot. */
export function fingerprintSnapshot(text) {
  // cyrb53: fast enough to run on every edit, and compact enough to keep in
  // the localStorage file index beside the path and mtime.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Fingerprint of the content a map would currently write to disk. */
export function fileFingerprint(map) {
  return fingerprintSnapshot(snapshotForDisk(map));
}

/** Normalize a whole library document; unknown or empty shapes return null. */
export function normalizeLibrary(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.maps)) return null;
  const maps = [];
  const ids = new Set();
  for (const rawMap of raw.maps) {
    const map = normalizeMap(rawMap);
    if (!map) continue;
    if (ids.has(map.id)) map.id = newId('map');
    ids.add(map.id);
    maps.push(map);
  }
  if (!maps.length) return null;
  const current = maps.find(m => m.id === raw.currentMapId) ?? maps[0];
  return { version: 1, maps, currentMapId: current.id };
}

/**
 * Validate and normalize a map export or paste payload before dispatching.
 * Returns the valid maps plus the number of candidate entries that were skipped.
 */
export function normalizeImportedMaps(raw) {
  const candidates = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.maps)
      ? raw.maps
      : raw?.map && typeof raw.map === 'object'
        ? [raw.map]
        : (raw?.nodes && raw?.rootId ? [raw] : []);
  const maps = [];
  let skipped = 0;
  for (const candidate of candidates) {
    const normalized = normalizeMap(candidate);
    if (normalized) {
      delete normalized.file;
      delete normalized.view;
      maps.push(normalized);
    } else skipped += 1;
  }
  return { maps, skipped };
}

export function readStoredLibrary(storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    if (typeof target?.getItem !== 'function') return { library: null, failed: false };
    const raw = target.getItem(STORAGE_KEY);
    if (!raw) return { library: null, failed: false };
    const library = normalizeLibrary(JSON.parse(raw));
    return { library, failed: !library };
  } catch {
    return { library: null, failed: true };
  }
}

export function stateForLibrary(library) {
  const current = library.maps.find(m => m.id === library.currentMapId) ?? library.maps[0];
  return {
    library: { ...library, currentMapId: current.id },
    selection: { kind: 'topic', id: current.rootId },
    multi: [current.rootId],
    editing: null,
    relatingFrom: null,
    notice: null,
    undo: [],
    redo: [],
  };
}

export function createInitialState(t, options = {}) {
  const map = createTemplate('welcome', t);
  const library = { version: 1, currentMapId: map.id, maps: [map] };
  const state = stateForLibrary(library);
  return options.failed ? notify(state, 'notice.restoreFailed', undefined, 'error') : state;
}

function normalizeSelection(state) {
  const map = currentMap(state);
  if (!map) return state;
  let selection = state.selection;
  const exists = selection && (
    ((selection.kind === 'topic') && !!map.nodes[selection.id])
    || (selection.kind === 'boundary' && !!map.boundaries[selection.id])
    || (selection.kind === 'relation' && !!map.relations[selection.id])
  );
  if (!exists) selection = { kind: 'topic', id: map.rootId };
  let multi = (state.multi ?? []).filter(id => map.nodes[id] && !isSummary(map.nodes[id]));
  if (selection.kind === 'topic') {
    if (isSummary(map.nodes[selection.id])) multi = [];
    else if (!multi.includes(selection.id)) multi = [selection.id, ...multi];
  } else {
    multi = [];
  }
  let editing = state.editing ?? null;
  if (editing) {
    const ok = editing.kind === 'topic' || editing.kind === 'callout'
      ? !!map.nodes[editing.id]
      : editing.kind === 'boundary' ? !!map.boundaries[editing.id] : !!map.relations[editing.id];
    if (!ok) editing = null;
  }
  const relatingFrom = state.relatingFrom && map.nodes[state.relatingFrom] ? state.relatingFrom : null;
  return { ...state, selection, multi, editing, relatingFrom };
}

/**
 * Apply one change to a cloned current map, record undo, normalize selection
 * and attach an optional notice. Returning {error} leaves the map untouched.
 */
function commit(state, mutate, finish, options = {}) {
  const map = currentMap(state);
  if (!map) return state;
  const draft = clone(map);
  const result = mutate(draft) ?? {};
  if (result.error) return notify(state, result.error, result.params, result.tone ?? 'error');
  if (result.changed === false) {
    if (!options.finishNoop) return state;
    let next = { ...state, editing: null, ...(finish ? finish(draft, result) : {}) };
    return normalizeSelection(next);
  }
  draft.updatedAt = Date.now();
  const library = {
    ...state.library,
    maps: state.library.maps.map(m => m.id === map.id ? draft : m),
  };
  let next = {
    ...state,
    library,
    undo: [...state.undo, map].slice(-MAX_UNDO),
    redo: [],
    editing: null,
    relatingFrom: null,
  };
  if (finish) next = { ...next, ...finish(draft, result) };
  if (options.editing !== undefined) next.editing = options.editing;
  next = normalizeSelection(next);
  if (result.notice) next = notify(next, result.notice, result.noticeParams, result.noticeTone ?? 'info');
  return next;
}

function resetForCurrentMap(state) {
  const map = currentMap(state);
  return normalizeSelection({
    ...state,
    selection: { kind: 'topic', id: map.rootId },
    multi: [map.rootId],
    editing: null,
    relatingFrom: null,
    undo: [],
    redo: [],
  });
}

function duplicateMapState(state, suffix = 'copy', sourceId = state.library.currentMapId) {
  const map = state.library.maps.find(m => m.id === sourceId);
  if (!map) return state;
  const copy = clone(map);
  copy.id = newId('map');
  copy.title = `${map.title} ${suffix}`.trim();
  copy.createdAt = Date.now();
  copy.updatedAt = copy.createdAt;
  delete copy.view;
  delete copy.file;
  const index = state.library.maps.findIndex(m => m.id === map.id);
  const maps = [...state.library.maps];
  maps.splice(index + 1, 0, copy);
  if (sourceId !== state.library.currentMapId) {
    return { ...state, library: { ...state.library, maps } };
  }
  return resetForCurrentMap({ ...state, library: { ...state.library, maps, currentMapId: copy.id }, notice: null });
}

function applyEditing(map, editing) {
  if (!editing) return false;
  const { kind, id, draft } = editing;
  const text = String(draft ?? '');
  if (kind === 'topic') {
    const node = map.nodes[id];
    if (!node || node.text === text.trim()) return false;
    node.text = text.trim();
    return true;
  }
  if (kind === 'callout') {
    const node = map.nodes[id];
    if (!node || isSummary(node) || node.callout === text.trim()) return false;
    node.callout = text.trim();
    return true;
  }
  if (kind === 'boundary') {
    const b = map.boundaries[id];
    if (!b || b.title === text.trim()) return false;
    b.title = text.trim();
    return true;
  }
  if (kind === 'relation') {
    const r = map.relations[id];
    if (!r || r.label === text.trim()) return false;
    r.label = text.trim();
    return true;
  }
  return false;
}

function editingSelection(map, editing, primaryId) {
  if (editing.kind === 'boundary') return { selection: { kind: 'boundary', id: primaryId }, multi: [] };
  if (editing.kind === 'relation') return { selection: { kind: 'relation', id: primaryId }, multi: [] };
  const node = map.nodes[primaryId];
  return {
    selection: { kind: 'topic', id: primaryId },
    multi: node && !isSummary(node) ? [primaryId] : [],
  };
}

export function reducer(state, action) {
  const map = currentMap(state);
  switch (action.type) {
    case 'SELECT': {
      if (!map) return state;
      const { kind, id, additive } = action;
      const valid = (kind === 'topic' && map.nodes[id])
        || (kind === 'boundary' && map.boundaries[id])
        || (kind === 'relation' && map.relations[id]);
      if (!valid) return state;
      if (additive && kind === 'topic' && !isSummary(map.nodes[id])) {
        if (id === map.rootId) {
          return normalizeSelection({ ...state, selection: { kind: 'topic', id }, multi: [id], editing: null, relatingFrom: null });
        }
        let multi = (state.multi ?? []).filter(x => map.nodes[x] && !isSummary(map.nodes[x]));
        if (multi.includes(id)) multi = multi.filter(x => x !== id);
        else multi = [...multi, id];
        if (!multi.length) multi = [map.rootId];
        const selection = multi.includes(id)
          ? { kind: 'topic', id }
          : { kind: 'topic', id: multi[multi.length - 1] };
        return normalizeSelection({ ...state, selection, multi, editing: null });
      }
      const multi = kind === 'topic' && !isSummary(map.nodes[id]) ? [id] : [];
      return normalizeSelection({
        ...state,
        selection: { kind, id },
        multi,
        editing: null,
        relatingFrom: null,
      });
    }

    case 'SELECT_EXTEND': {
      if (!map) return state;
      const { id } = action;
      const node = map.nodes[id];
      if (!node || id === map.rootId || isSummary(node)) {
        return reducer(state, { type: 'SELECT', kind: 'topic', id });
      }
      const base = (state.multi ?? []).filter(x => map.nodes[x] && x !== map.rootId && !isSummary(map.nodes[x]));
      const multi = [...new Set([...base, id])];
      return normalizeSelection({
        ...state,
        selection: { kind: 'topic', id },
        multi,
        editing: null,
        relatingFrom: null,
      });
    }

    case 'EDIT_BEGIN': {
      if (!map) return state;
      const kind = action.kind ?? (state.selection.kind === 'topic' ? 'topic' : state.selection.kind);
      const id = action.id ?? state.selection.id;
      let draft;
      if (kind === 'topic') draft = map.nodes[id]?.text;
      else if (kind === 'callout') draft = map.nodes[id]?.callout;
      else if (kind === 'boundary') draft = map.boundaries[id]?.title;
      else if (kind === 'relation') draft = map.relations[id]?.label;
      if (draft === undefined) return state;
      const editing = { kind, id, draft };
      const next = { ...state, ...editingSelection(map, editing, id), editing };
      return normalizeSelection(next);
    }

    case 'EDIT_CHANGE':
      return state.editing ? { ...state, editing: { ...state.editing, draft: action.draft } } : state;

    case 'EDIT_CANCEL':
      return state.editing ? { ...state, editing: null } : state;

    case 'EDIT_COMMIT': {
      if (!state.editing) return state;
      return commit(state, draft => ({ changed: applyEditing(draft, state.editing) }), undefined, { finishNoop: true });
    }

    case 'EDIT_TAB': {
      if (!state.editing) return state;
      const editing = state.editing;
      const label = action.label ?? 'New topic';
      const result = commit(state, draft => {
        const changed = applyEditing(draft, editing);
        let id = null;
        if (editing.kind === 'topic' || editing.kind === 'callout') {
          id = addChild(draft, editing.id, label);
        }
        return { changed: changed || !!id, id };
      }, (draft, res) => {
        if (!res.id) return { editing: null };
        return {
          selection: { kind: 'topic', id: res.id },
          multi: [res.id],
          editing: { kind: 'topic', id: res.id, draft: label },
        };
      });
      return result;
    }

    case 'ESC_RELATE':
      return state.relatingFrom ? { ...state, relatingFrom: null } : state;

    case 'RELATE_START': {
      const id = action.id ?? state.selection.id;
      if (!map.nodes[id]) return notify(state, 'notice.selectTopic', undefined, 'error');
      return { ...state, relatingFrom: id, editing: null };
    }

    case 'RELATE_TO': {
      const from = state.relatingFrom;
      if (!from) return state;
      const label = action.label ?? 'relates to';
      return commit(state, draft => {
        const result = createRelation(draft, from, action.targetId, label);
        if (result.error) return result;
        return { id: result.id };
      }, (draft, res) => ({
        selection: { kind: 'relation', id: res.id },
        multi: [],
        editing: { kind: 'relation', id: res.id, draft: label },
      }));
    }

    case 'ADD_CHILD': {
      const label = action.label ?? 'New topic';
      const parentId = state.selection.kind === 'topic' ? state.selection.id : map.rootId;
      if (!map.nodes[parentId]) return notify(state, 'notice.rangeInvalid', undefined, 'error');
      return commit(state, draft => {
        const id = addChild(draft, parentId, label);
        return id ? { id } : { error: 'notice.rangeInvalid' };
      }, (draft, res) => ({
        selection: { kind: 'topic', id: res.id },
        multi: [res.id],
        editing: { kind: 'topic', id: res.id, draft: label },
      }));
    }

    case 'ADD_SIBLING': {
      if (state.selection.kind !== 'topic') return notify(state, 'notice.selectTopic', undefined, 'error');
      const id = state.selection.id;
      const label = action.label ?? 'New topic';
      if (id === map.rootId) {
        return reducer(state, { type: 'ADD_CHILD', label });
      }
      if (isSummary(map.nodes[id])) return notify(state, 'notice.summaryNoSibling', undefined, 'error');
      return commit(state, draft => {
        const newId = addSibling(draft, id, action.above === true);
        return newId ? { id: newId } : { error: 'notice.cannotAddSibling' };
      }, (draft, res) => ({
        selection: { kind: 'topic', id: res.id },
        multi: [res.id],
        editing: { kind: 'topic', id: res.id, draft: label },
      }));
    }

    case 'DELETE_SELECTION': {
      const sel = state.selection;
      const depthOf = id => {
        let node = map.nodes[id];
        let depth = 0;
        const seen = new Set();
        while (node?.parentId && !seen.has(node.id)) {
          seen.add(node.id);
          depth += 1;
          node = map.nodes[node.parentId];
        }
        return depth;
      };
      const targetIds = sel.kind === 'topic'
        ? [...new Set(state.multi.length ? state.multi : [sel.id])].filter(id => id !== map.rootId && map.nodes[id]).sort((a, b) => depthOf(b) - depthOf(a))
        : [];
      if (sel.kind === 'topic' && !targetIds.length) {
        return notify(state, 'notice.rootDelete', undefined, 'error');
      }
      let fallback = map.rootId;
      if (sel.kind === 'topic') fallback = map.nodes[sel.id]?.parentId ?? map.rootId;
      else if (sel.kind === 'boundary') fallback = map.boundaries[sel.id]?.covers.find(id => map.nodes[id]) ?? map.rootId;
      else if (sel.kind === 'relation') fallback = map.relations[sel.id]?.from ?? map.rootId;
      return commit(state, draft => {
        let deleted = false;
        if (sel.kind === 'topic') {
          for (const id of targetIds) {
            if (draft.nodes[id] && removeNode(draft, id)) deleted = true;
          }
        } else {
          deleted = deleteSelection(draft, sel);
        }
        return deleted ? {} : { error: 'notice.deleteFailed' };
      }, () => ({ selection: { kind: 'topic', id: fallback }, multi: [fallback] }));
    }

    case 'DUPLICATE_SELECTION': {
      const sel = state.selection;
      if (sel.kind !== 'topic') return notify(state, 'notice.duplicateUnsupported', undefined, 'error');
      if (sel.id === map.rootId) return duplicateMapState(state, action.copySuffix ?? 'copy');
      if (isSummary(map.nodes[sel.id])) return notify(state, 'notice.duplicateUnsupported', undefined, 'error');
      return commit(state, draft => {
        const id = duplicateNode(draft, sel.id);
        return id ? { id } : { error: 'notice.duplicateUnsupported' };
      }, (draft, res) => ({
        selection: { kind: 'topic', id: res.id },
        multi: [res.id],
      }));
    }

    case 'TOGGLE_FOLD': {
      return commit(state, draft => {
        const changed = toggleFold(draft, state.selection.id);
        return changed ? {} : { error: 'notice.foldEmpty' };
      });
    }

    case 'TOGGLE_FOLD_NODE': {
      return commit(state, draft => {
        const changed = toggleFold(draft, action.id);
        return changed ? {} : { error: 'notice.foldEmpty' };
      });
    }

    case 'TOGGLE_HIGHLIGHT': {
      if (state.selection.kind !== 'topic') return notify(state, 'notice.selectTopic', undefined, 'error');
      const targetIds = [...new Set(state.multi.length ? state.multi : [state.selection.id])]
        .filter(id => map.nodes[id] && id !== map.rootId && !isSummary(map.nodes[id]));
      if (!targetIds.length) return notify(state, 'notice.highlightUnsupported', undefined, 'error');
      return commit(state, draft => {
        const allHighlighted = targetIds.every(id => draft.nodes[id].highlighted);
        for (const id of targetIds) draft.nodes[id].highlighted = !allHighlighted;
        return {};
      });
    }

    case 'MOVE_SELECTION': {
      if (state.selection.kind === 'boundary') {
        const targetId = state.selection.id;
        return commit(state, draft => {
          const changed = moveBoundary(draft, targetId, action.up === true);
          return changed ? {} : { error: 'notice.cannotMove' };
        });
      }
      if (state.selection.kind !== 'topic') return notify(state, 'notice.selectTopic', undefined, 'error');
      const targetId = state.selection.id;
      return commit(state, draft => {
        const changed = moveNode(draft, targetId, action.up === true);
        return changed ? {} : { error: 'notice.cannotMove' };
      });
    }

    case 'CHANGE_LEVEL': {
      if (state.selection.kind !== 'topic') return notify(state, 'notice.selectTopic', undefined, 'error');
      const id = state.selection.id;
      if (id === map.rootId) return notify(state, 'notice.cannotChangeLevel', undefined, 'error');
      const side = computeSides(map).get(id) ?? 'R';
      const towardRoot = (side === 'R' && action.direction === 'left') || (side === 'L' && action.direction === 'right');
      return commit(state, draft => {
        const changed = towardRoot ? promote(draft, id) : demote(draft, id);
        return changed ? {} : { error: 'notice.cannotChangeLevel' };
      });
    }

    case 'DROP': {
      const { nodeId, target } = action;
      if (!map.nodes[nodeId] || nodeId === map.rootId) return state;
      return commit(state, draft => {
        const changed = dropNode(draft, nodeId, target);
        return changed ? {} : { error: action.errorKey ?? 'notice.cannotDrop' };
      }, (draft, res) => ({ selection: { kind: 'topic', id: nodeId }, multi: [nodeId] }));
    }

    case 'SET_NODE_TEXT': {
      return commit(state, draft => {
        const node = draft.nodes[action.id];
        const text = String(action.text ?? '').trim();
        if (!node || node.text === text) return { changed: false };
        node.text = text;
        return {};
      });
    }

    case 'SET_NOTE': {
      return commit(state, draft => {
        const node = draft.nodes[action.id];
        if (!node || node.note === String(action.note ?? '')) return { changed: false };
        node.note = String(action.note ?? '');
        return {};
      });
    }

    case 'SET_CALLOUT': {
      return commit(state, draft => {
        const result = setCallout(draft, action.id, action.callout);
        return result ? {} : { error: 'notice.calloutUnsupported' };
      });
    }

    case 'ADD_CALLOUT': {
      if (state.selection.kind !== 'topic') return notify(state, 'notice.selectTopic', undefined, 'error');
      const id = state.selection.id;
      const node = map.nodes[id];
      if (!node) return notify(state, 'notice.selectTopic', undefined, 'error');
      if (isSummary(node)) return notify(state, 'notice.calloutUnsupported', undefined, 'error');
      if (node.callout?.trim()) {
        return normalizeSelection({
          ...state,
          selection: { kind: 'topic', id },
          editing: { kind: 'callout', id, draft: node.callout },
        });
      }
      const label = action.label ?? 'Callout';
      return commit(state, draft => {
        setCallout(draft, id, label);
        return {};
      }, () => ({
        selection: { kind: 'topic', id },
        multi: [id],
        editing: { kind: 'callout', id, draft: label },
      }));
    }

    case 'CREATE_SUMMARY': {
      if (state.selection.kind !== 'topic') return notify(state, 'notice.rangeInvalid', undefined, 'error');
      const ids = state.multi.length ? state.multi : [state.selection.id];
      const label = action.label ?? 'Summary';
      return commit(state, draft => {
        const result = createSummary(draft, ids, label);
        return result.error ? result : { id: result.id };
      }, (draft, res) => ({
        selection: { kind: 'topic', id: res.id },
        multi: [],
        editing: { kind: 'topic', id: res.id, draft: label },
      }));
    }

    case 'CREATE_BOUNDARY': {
      if (state.selection.kind !== 'topic') return notify(state, 'notice.rangeInvalid', undefined, 'error');
      const ids = state.multi.length ? state.multi : [state.selection.id];
      const title = action.title ?? 'Boundary';
      return commit(state, draft => {
        const result = createBoundary(draft, ids, title);
        return result.error ? result : { id: result.id };
      }, (draft, res) => ({
        selection: { kind: 'boundary', id: res.id },
        multi: [],
        editing: { kind: 'boundary', id: res.id, draft: title },
      }));
    }

    case 'SET_MAP_TITLE': {
      return commit(state, draft => {
        const title = String(action.title ?? '').trim();
        if (title === draft.title) return { changed: false };
        draft.title = title;
        return {};
      });
    }

    case 'SET_BOUNDARY_TITLE': {
      return commit(state, draft => {
        const boundary = draft.boundaries[action.id];
        const title = String(action.title ?? '').trim();
        if (!boundary || boundary.title === title) return { changed: false };
        boundary.title = title;
        return {};
      });
    }

    case 'SET_RELATION_LABEL': {
      return commit(state, draft => {
        const relation = draft.relations[action.id];
        const label = String(action.label ?? '').trim();
        if (!relation || relation.label === label) return { changed: false };
        relation.label = label;
        return {};
      });
    }

    case 'SET_STRUCTURE': {
      const next = action.structure;
      if (!['balanced', 'free', 'right', 'left'].includes(next) || map.structure === next) return state;
      return commit(state, draft => {
        if (next === 'free') {
          const sides = computeSides(draft);
          for (const id of draft.nodes[draft.rootId].children) {
            const node = draft.nodes[id];
            if (node) node.side = sides.get(id) ?? node.side ?? 'R';
          }
        }
        draft.structure = next;
        return {};
      });
    }

    case 'SET_THEME': {
      if (!THEME_IDS.includes(action.theme) || map.theme === action.theme) return state;
      return commit(state, draft => {
        draft.theme = action.theme;
        return {};
      });
    }

    case 'SET_AUTO_ALIGN': {
      const value = action.value !== false;
      if (map.autoAlign === value) return state;
      return commit(state, draft => {
        draft.autoAlign = value;
        return {};
      });
    }

    case 'RESET_LAYOUT': {
      return commit(state, draft => {
        draft.autoAlign = true;
        for (const node of Object.values(draft.nodes)) {
          node.offset = { x: 0, y: 0 };
          node.folded = false;
        }
        return { notice: 'notice.layoutReset' };
      });
    }

    case 'PASTE_OUTLINE': {
      const items = Array.isArray(action.items) ? action.items : [];
      if (!items.length) return notify(state, 'notice.pasteEmpty', undefined, 'error');
      const parentId = state.selection.kind === 'topic' ? state.selection.id : map.rootId;
      return commit(state, draft => {
        const created = applyOutline(draft, parentId, items);
        return created.length ? { created } : { error: 'notice.pasteEmpty' };
      }, (draft, res) => {
        const first = res.created[0];
        return {
          selection: { kind: 'topic', id: first },
          multi: [first],
        };
      });
    }

    case 'NOTICE':
      return notify(state, action.key, action.params, action.tone ?? 'info');

    case 'CLEAR_NOTICE':
      if (!state.notice || (action.id !== undefined && state.notice.id !== action.id)) return state;
      return { ...state, notice: null };

    case 'ADD_MAP': {
      const newMap = normalizeMap(action.map);
      if (!newMap) return notify(state, 'notice.importFailed', undefined, 'error');
      const library = {
        version: 1,
        currentMapId: newMap.id,
        maps: [...state.library.maps, newMap],
      };
      return { ...resetForCurrentMap({ ...state, library }), notice: null };
    }

    case 'ATTACH_FILE': {
      const file = action.file;
      if (!file || typeof file.path !== 'string' || !file.path) return state;
      const existing = state.library.maps.find(m => m.id === action.mapId);
      if (!existing) return state;
      const cleanFile = { path: file.path };
      if (Number.isFinite(file.mtimeMs)) cleanFile.mtimeMs = file.mtimeMs;
      if (Number.isFinite(file.savedAt)) cleanFile.savedAt = file.savedAt;
      if (typeof file.snapshot === 'string' && file.snapshot) cleanFile.snapshot = file.snapshot;
      else if (existing.file?.snapshot && existing.file.path === file.path) cleanFile.snapshot = existing.file.snapshot;
      return {
        ...state,
        library: {
          ...state.library,
          maps: state.library.maps.map(m => m.id === action.mapId ? { ...m, file: cleanFile } : m),
        },
      };
    }

    case 'HYDRATE_MAP': {
      const index = state.library.maps.findIndex(m => m.id === action.mapId);
      if (index < 0) return state;
      const current = state.library.maps[index];
      const hydrated = normalizeMap(action.content);
      if (!hydrated) return state;
      hydrated.id = current.id;
      delete hydrated.view;
      delete hydrated.file;
      if (action.file && typeof action.file.path === 'string' && action.file.path) {
        hydrated.file = { path: action.file.path };
        if (Number.isFinite(action.file.mtimeMs)) hydrated.file.mtimeMs = action.file.mtimeMs;
        if (Number.isFinite(action.file.savedAt)) hydrated.file.savedAt = action.file.savedAt;
      } else if (current.file) {
        hydrated.file = { ...current.file };
      }
      if (hydrated.file) hydrated.file.snapshot = fileFingerprint(hydrated);
      if (current.view) hydrated.view = current.view;
      const maps = state.library.maps.map((m, i) => i === index ? hydrated : m);
      const isCurrent = state.library.currentMapId === current.id;
      return normalizeSelection({
        ...state,
        library: { ...state.library, maps },
        undo: isCurrent ? [] : state.undo,
        redo: isCurrent ? [] : state.redo,
        editing: isCurrent ? null : state.editing,
        relatingFrom: isCurrent ? null : state.relatingFrom,
      });
    }

    case 'SWITCH_MAP': {
      if (!state.library.maps.some(m => m.id === action.id) || action.id === state.library.currentMapId) return state;
      return resetForCurrentMap({ ...state, library: { ...state.library, currentMapId: action.id }, notice: null });
    }

    case 'DUPLICATE_MAP':
      return duplicateMapState(state, action.copySuffix ?? 'copy', action.id ?? state.library.currentMapId);

    case 'DELETE_MAP': {
      const maps = state.library.maps;
      if (maps.length <= 1) return notify(state, 'notice.lastMap', undefined, 'error');
      const index = maps.findIndex(m => m.id === action.id);
      if (index < 0) return state;
      const remaining = maps.filter(m => m.id !== action.id);
      const deletingCurrent = state.library.currentMapId === action.id;
      if (!deletingCurrent) {
        return { ...state, library: { ...state.library, maps: remaining } };
      }
      const nextCurrent = remaining[Math.min(index, remaining.length - 1)];
      return resetForCurrentMap({
        ...state,
        library: { version: 1, maps: remaining, currentMapId: nextCurrent.id },
        notice: null,
      });
    }

    case 'IMPORT_MAPS': {
      const imported = Array.isArray(action.maps)
        ? action.maps.map(normalizeMap).filter(Boolean).map(m => {
          delete m.file;
          delete m.view;
          return m;
        })
        : [];
      if (!imported.length) return notify(state, 'notice.importFailed', undefined, 'error');
      // A library import is always a set of new copies. Fresh identities also
      // keep them away from file/path caches for any map deleted earlier.
      const fresh = imported.map(m => {
        m.id = newId('map');
        return m;
      });
      const library = {
        version: 1,
        maps: [...state.library.maps, ...fresh],
        currentMapId: fresh[0].id,
      };
      return {
        ...resetForCurrentMap({ ...state, library }),
        notice: {
          id: ++noticeSequence,
          key: action.skipped > 0 ? 'notice.mapsImportedPartial' : 'notice.mapsImported',
          params: action.skipped > 0 ? { count: fresh.length, skipped: action.skipped } : { count: fresh.length },
          tone: 'info',
        },
      };
    }

    case 'IMPORT_FILE_MAP': {
      const imported = normalizeMap(action.map);
      if (!imported || typeof action.path !== 'string' || !action.path) {
        return notify(state, 'notice.importFailed', undefined, 'error');
      }
      delete imported.file;
      delete imported.view;
      const samePath = (a, b) => {
        const left = String(a ?? '').replace(/\\/g, '/').replace(/\/+$/g, '');
        const right = String(b ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
        const windowsPath = /^(?:[A-Za-z]:\/|\/\/)/;
        return windowsPath.test(left) && windowsPath.test(right) ? left.toLowerCase() === right.toLowerCase() : left === right;
      };
      const existingIndex = state.library.maps.findIndex(m => m.file?.path && samePath(m.file.path, action.path));
      if (existingIndex >= 0) {
        const existing = state.library.maps[existingIndex];
        imported.id = existing.id;
        imported.file = {
          path: action.path,
          ...(Number.isFinite(action.mtimeMs) ? { mtimeMs: action.mtimeMs } : {}),
          snapshot: fileFingerprint(imported),
        };
        if (existing.view) imported.view = existing.view;
        const maps = state.library.maps.map((m, i) => i === existingIndex ? imported : m);
        const library = { ...state.library, maps, currentMapId: imported.id };
        return {
          ...resetForCurrentMap({ ...state, library }),
          notice: { id: ++noticeSequence, key: 'notice.fileImportedExisting', params: { title: imported.title }, tone: 'info' },
        };
      }
      if (state.library.maps.some(m => m.id === imported.id)) imported.id = newId('map');
      imported.file = {
        path: action.path,
        ...(Number.isFinite(action.mtimeMs) ? { mtimeMs: action.mtimeMs } : {}),
        snapshot: fileFingerprint(imported),
      };
      const library = {
        version: 1,
        maps: [...state.library.maps, imported],
        currentMapId: imported.id,
      };
      return {
        ...resetForCurrentMap({ ...state, library }),
        notice: { id: ++noticeSequence, key: 'notice.fileImported', params: { title: imported.title }, tone: 'info' },
      };
    }

    case 'SET_VIEW': {
      const view = action.view;
      if (!view || !Number.isFinite(view.x) || !Number.isFinite(view.y) || !Number.isFinite(view.zoom)) return state;
      return {
        ...state,
        library: {
          ...state.library,
          maps: state.library.maps.map(m => m.id === map.id ? { ...m, view: { x: view.x, y: view.y, zoom: view.zoom } } : m),
        },
      };
    }

    case 'UNDO':
    case 'REDO': {
      const from = action.type === 'UNDO' ? state.undo : state.redo;
      const to = action.type === 'UNDO' ? state.redo : state.undo;
      if (!from.length) return state;
      const snapshot = from[from.length - 1];
      const mapIndex = state.library.maps.findIndex(m => m.id === map.id);
      const restored = clone(snapshot);
      if (map.view) restored.view = { ...map.view };
      if (map.file) restored.file = clone(map.file);
      else delete restored.file;
      const library = {
        ...state.library,
        maps: state.library.maps.map((m, i) => i === mapIndex ? restored : m),
      };
      return normalizeSelection({
        ...state,
        library,
        [action.type === 'UNDO' ? 'undo' : 'redo']: from.slice(0, -1),
        [action.type === 'UNDO' ? 'redo' : 'undo']: [...to, map].slice(-MAX_UNDO),
        editing: null,
        relatingFrom: null,
      });
    }

    default:
      return state;
  }
}

export function currentMapOf(state) {
  return currentMap(state);
}

export function canUndo(state) {
  return state.undo.length > 0;
}

export function canRedo(state) {
  return state.redo.length > 0;
}
