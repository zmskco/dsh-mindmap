/**
 * Native mind-map document model.
 *
 * The model is normalized so every topic, summary, boundary and relationship
 * can be addressed by id; UI, keyboard commands, Markdown and layout all share
 * these operations. Side assignment and balanced splitting follow the logic
 * of Excalidraw Mind Map (MIT, Roman Provazník), adapted to a JSON document.
 */

import { parseOutline, toMarkdown } from './outline.js';

export const STRUCTURES = ['balanced', 'free', 'right', 'left'];
export const SCHEMA_VERSION = 1;
const MAX_BRANCHES = 6;

let sequence = 0;
export function newId(prefix = 'n') {
  sequence += 1;
  return `${prefix}_${Date.now().toString(36)}${sequence.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function clone(value) {
  return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

export function structureOf(map) {
  return STRUCTURES.includes(map?.structure) ? map.structure : 'balanced';
}

export function isSummary(node) {
  return Array.isArray(node?.summaryOf);
}

export function isRoot(map, id) {
  return map.rootId === id;
}

export function makeNode({ id = newId('n'), parentId, text = '', note = '', callout = '', summaryOf, side } = {}) {
  const node = {
    id,
    parentId: parentId ?? null,
    text,
    note,
    callout,
    folded: false,
    highlighted: false,
    children: [],
    summaries: [],
    offset: { x: 0, y: 0 },
  };
  if (summaryOf) node.summaryOf = [...summaryOf];
  if (side) node.side = side;
  return node;
}

export function createMap(options = {}) {
  const rootId = newId('root');
  const root = makeNode({ id: rootId, parentId: null, text: options.rootText ?? 'Central topic' });
  const now = Date.now();
  return {
    id: newId('map'),
    version: SCHEMA_VERSION,
    title: options.title ?? 'Untitled map',
    rootId,
    structure: STRUCTURES.includes(options.structure) ? options.structure : 'balanced',
    theme: options.theme ?? 'classic',
    autoAlign: options.autoAlign !== false,
    nodes: { [rootId]: root },
    boundaries: {},
    relations: {},
    createdAt: now,
    updatedAt: now,
  };
}

/** Return the canonical root-child order: right side top-to-bottom followed by left side bottom-to-top. */
function rebuildRootOrder(root, rLine, lLine) {
  root.children = [...rLine, ...[...lLine].reverse()];
}

/**
 * Resolve which side every node is shown on. Balanced maps split main topics
 * evenly without cutting a boundary or summary; free maps keep the stored
 * side; one-sided structures force every main topic to that side.
 */
export function computeSides(map) {
  const nodes = map.nodes;
  const root = nodes[map.rootId];
  const result = new Map();
  if (!root) return result;
  result.set(root.id, null);
  const structure = structureOf(map);
  const fixed = structure === 'right' ? 'R' : structure === 'left' ? 'L' : null;
  const balanced = new Map();

  const validMainIds = root.children.filter(id => nodes[id]);
  if (structure === 'balanced') {
    const ranges = [
      ...Object.values(map.boundaries ?? {}).filter(b => b.parentId === root.id).map(b => b.covers),
      ...root.summaries.map(id => nodes[id]?.summaryOf).filter(Boolean),
    ].map(ids => ids.map(id => validMainIds.indexOf(id)).filter(i => i >= 0))
      .filter(idx => idx.length)
      .map(idx => [Math.min(...idx), Math.max(...idx)]);
    const half = balancedSplit(validMainIds.length, ranges);
    validMainIds.forEach((id, index) => balanced.set(id, index < half ? 'R' : 'L'));
  }

  const sideForMain = node => fixed ?? balanced.get(node.id) ?? node.side ?? 'R';
  const visited = new Set([root.id]);

  const visit = (node, side) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);

    for (const cid of node.children) {
      const child = nodes[cid];
      if (!child || visited.has(child.id)) continue;
      const childSide = node.id === root.id ? sideForMain(child) : side;
      result.set(child.id, childSide);
      visit(child, childSide);
    }
    for (const sid of node.summaries) {
      const summary = nodes[sid];
      if (!summary || visited.has(summary.id)) continue;
      let summarySide = side;
      if (node.id === root.id) {
        const anchor = (summary.summaryOf ?? []).map(id => nodes[id]).find(n => n && n.parentId === root.id);
        summarySide = anchor ? sideForMain(anchor) : sideForMain(summary);
      }
      result.set(summary.id, summarySide);
      visit(summary, summarySide);
    }
  };
  visit(root, null);
  for (const node of Object.values(nodes)) {
    if (!result.has(node.id)) {
      // Corrupted or orphaned data: attach its display to a deterministic side.
      result.set(node.id, node.id === root.id ? null : sideForMain(node));
    }
  }
  return result;
}

/** How many of a balanced map's main topics go right. */
export function balancedSplit(count, ranges) {
  const half = Math.ceil(count / 2);
  const cuts = k => ranges.some(([from, to]) => from < k && k <= to);
  for (let d = 0; ; d++) {
    for (const k of [half + d, half - d]) {
      if (k >= 0 && k <= count && !cuts(k)) return k;
    }
  }
}

/** Ordered normal siblings on one side, in visual top-to-bottom order. */
export function visibleLine(map, parentId, side, sides = computeSides(map)) {
  const parent = map.nodes[parentId];
  if (!parent) return [];
  let ids = parent.children.filter(id => {
    const c = map.nodes[id];
    if (!c) return false;
    return parentId !== map.rootId || sides.get(id) === side;
  });
  // The root stores right side top-to-bottom and left side bottom-to-top.
  if (parentId === map.rootId && side === 'L') ids = [...ids].reverse();
  return ids;
}

/** All ids below node (including summary nodes and their subtopics). */
export function subtreeIds(map, nodeId) {
  const seen = new Set();
  const out = [];
  const walk = id => {
    if (seen.has(id)) return;
    const node = map.nodes[id];
    if (!node) return;
    seen.add(id);
    out.push(id);
    for (const cid of node.children) walk(cid);
    for (const sid of node.summaries) walk(sid);
  };
  walk(nodeId);
  return out;
}

export function hiddenCount(map, nodeId) {
  return Math.max(0, subtreeIds(map, nodeId).length - 1);
}

/** Add a normal subtopic (or a main topic when parent is the root). */
export function addChild(map, parentId, text = 'New topic') {
  const parent = map.nodes[parentId];
  if (!parent) return null;
  const node = makeNode({ parentId, text });
  if (parentId === map.rootId) {
    const structure = structureOf(map);
    node.side = structure === 'left' ? 'L' : structure === 'right' ? 'R' : chooseBalancedSide(map, parent);
  }
  map.nodes[node.id] = node;
  parent.children.push(node.id);
  parent.folded = false;
  return node.id;
}

function chooseBalancedSide(map, root) {
  const right = root.children.filter(id => map.nodes[id]?.side === 'R').length;
  return right <= root.children.length - right ? 'R' : 'L';
}

/**
 * Insert a new node next to an anchor sibling in visual order ("before" or "after").
 * The root's canonical order is rebuilt from its two visual lines.
 */
function insertRelative(map, parentId, childId, anchorId, place, sidesBefore) {
  const parent = map.nodes[parentId];
  const child = map.nodes[childId];
  if (!parent || !child) return false;
  const sides = sidesBefore ?? computeSides(map);
  const isRoot = parentId === map.rootId;
  const anchorSide = isRoot ? (sides.get(anchorId) ?? map.nodes[anchorId]?.side ?? 'R') : undefined;
  const anchorIndex = parent.children.indexOf(anchorId);
  if (anchorIndex < 0) return false;

  if (!isRoot) {
    parent.children = parent.children.filter(id => id !== childId);
    const idx = parent.children.indexOf(anchorId);
    parent.children.splice(place === 'before' ? idx : idx + 1, 0, childId);
    return true;
  }

  // Root children are stored as right-line + reversed left-line; derive both
  // lines without this child first, then rebuild the canonical order.
  const rightLine = visibleLine(map, map.rootId, 'R', sides).filter(id => id !== childId);
  const leftLine = visibleLine(map, map.rootId, 'L', sides).filter(id => id !== childId);
  const line = anchorSide === 'R' ? rightLine : leftLine;
  const idx = line.indexOf(anchorId);
  if (idx < 0) return false;
  line.splice(place === 'before' ? idx : idx + 1, 0, childId);
  child.side = anchorSide;
  rebuildRootOrder(parent, rightLine, leftLine);
  return true;
}

function appendAsMain(map, childId, side) {
  const root = map.nodes[map.rootId];
  const child = map.nodes[childId];
  if (!root || !child) return;
  const sides = computeSides(map);
  const rightLine = visibleLine(map, root.id, 'R', sides).filter(id => id !== childId);
  const leftLine = visibleLine(map, root.id, 'L', sides).filter(id => id !== childId);
  child.side = side;
  if (side === 'L') leftLine.push(childId);
  else rightLine.push(childId);
  rebuildRootOrder(root, rightLine, leftLine);
}

/** Add a sibling below or above in visual order. A root Enter adds a child. */
export function addSibling(map, nodeId, above = false) {
  const node = map.nodes[nodeId];
  if (!node) return null;
  if (node.id === map.rootId) return addChild(map, node.id);
  if (isSummary(node)) return null;
  const parent = map.nodes[node.parentId];
  if (!parent) return null;
  const sides = computeSides(map);
  const side = sides.get(node.id) ?? 'R';
  const sibling = makeNode({ parentId: parent.id, text: 'New topic', side: parent.id === map.rootId ? side : undefined });
  map.nodes[sibling.id] = sibling;
  if (!insertRelative(map, parent.id, sibling.id, node.id, above ? 'before' : 'after', sides)) {
    delete map.nodes[sibling.id];
    return null;
  }
  parent.folded = false;

  // A new sibling joins the ranges around the anchor, like XMind.
  for (const sid of parent.summaries) {
    const s = map.nodes[sid];
    if (s?.summaryOf?.includes(node.id)) s.summaryOf.push(sibling.id);
  }
  for (const b of Object.values(map.boundaries)) {
    if (b.parentId === parent.id && b.covers.includes(node.id)) b.covers.push(sibling.id);
  }
  return sibling.id;
}

function addGoneSubtree(map, id, gone) {
  for (const sub of subtreeIds(map, id)) gone.add(sub);
}

/**
 * Delete a topic (and its subtree, summaries, boundaries and relationships).
 * Summaries and boundaries that lose every covered sibling are removed too.
 */
export function removeNode(map, nodeId) {
  const target = map.nodes[nodeId];
  if (!target || nodeId === map.rootId) return false;
  const parent = map.nodes[target.parentId];
  if (parent) {
    parent.children = parent.children.filter(id => id !== nodeId);
    parent.summaries = parent.summaries.filter(id => id !== nodeId);
  }
  const gone = new Set(subtreeIds(map, nodeId));
  for (const id of gone) delete map.nodes[id];

  let changed = true;
  while (changed) {
    changed = false;
    for (const node of Object.values(map.nodes)) {
      if (node.children.some(id => gone.has(id))) {
        node.children = node.children.filter(id => !gone.has(id));
        changed = true;
      }
      if (node.summaries.some(id => gone.has(id))) {
        node.summaries = node.summaries.filter(id => !gone.has(id));
        changed = true;
      }
      if (node.summaryOf) {
        const covers = node.summaryOf.filter(id => !gone.has(id) && map.nodes[id]?.parentId === node.parentId);
        if (covers.length !== node.summaryOf.length) {
          node.summaryOf = covers;
          changed = true;
        }
        if (!covers.length) {
          const before = gone.size;
          addGoneSubtree(map, node.id, gone);
          if (gone.size !== before) {
            for (const id of subtreeIds(map, node.id)) delete map.nodes[id];
            changed = true;
          }
        }
      }
    }
    for (const [id, b] of Object.entries(map.boundaries)) {
      if (gone.has(b.parentId)) {
        delete map.boundaries[id];
        changed = true;
        continue;
      }
      const covers = b.covers.filter(x => !gone.has(x) && map.nodes[x]?.parentId === b.parentId);
      if (covers.length !== b.covers.length) {
        b.covers = covers;
        changed = true;
      }
      if (!covers.length) {
        delete map.boundaries[id];
        changed = true;
      }
    }
    for (const [id, r] of Object.entries(map.relations)) {
      if (gone.has(r.from) || gone.has(r.to)) {
        delete map.relations[id];
        changed = true;
      }
    }
  }
  return true;
}

/** Remove a selection of any kind; root deletion is refused. */
export function deleteSelection(map, selection) {
  if (!selection) return false;
  if (selection.kind === 'relation') {
    if (!map.relations[selection.id]) return false;
    delete map.relations[selection.id];
    return true;
  }
  if (selection.kind === 'boundary') {
    if (!map.boundaries[selection.id]) return false;
    delete map.boundaries[selection.id];
    return true;
  }
  if (selection.kind === 'topic' || selection.kind === 'summary') {
    if (selection.id === map.rootId) return false;
    return removeNode(map, selection.id);
  }
  return false;
}

/** Toggle collapsed state. The root folds the whole map; the badge count matches hiddenCount. */
export function toggleFold(map, nodeId) {
  const node = map.nodes[nodeId];
  if (!node) return false;
  if (!node.children.length && !node.summaries.length) return false;
  node.folded = !node.folded;
  return true;
}

export function toggleHighlight(map, nodeId) {
  const node = map.nodes[nodeId];
  if (!node || nodeId === map.rootId || isSummary(node)) return false;
  node.highlighted = !node.highlighted;
  return true;
}

export function setNodeText(map, nodeId, text) {
  const node = map.nodes[nodeId];
  if (!node) return false;
  node.text = String(text ?? '');
  return true;
}

export function setNote(map, nodeId, note) {
  const node = map.nodes[nodeId];
  if (!node) return false;
  node.note = String(note ?? '');
  return true;
}

export function setCallout(map, nodeId, callout) {
  const node = map.nodes[nodeId];
  if (!node || isSummary(node)) return false;
  node.callout = String(callout ?? '');
  return true;
}

function leaveParentRanges(map, parentId, ids) {
  const parent = map.nodes[parentId];
  if (!parent) return;
  const leaving = new Set(ids);
  for (const sid of [...parent.summaries]) {
    const summary = map.nodes[sid];
    if (!summary?.summaryOf) continue;
    if (!summary.summaryOf.some(id => leaving.has(id))) continue;
    summary.summaryOf = summary.summaryOf.filter(id => !leaving.has(id));
    if (!summary.summaryOf.length) removeNode(map, sid);
  }
  for (const [bid, b] of Object.entries(map.boundaries)) {
    if (b.parentId !== parentId || !b.covers.some(id => leaving.has(id))) continue;
    b.covers = b.covers.filter(id => !leaving.has(id));
    if (!b.covers.length) delete map.boundaries[bid];
  }
}

/** Move a topic one visual place up or down among siblings, respecting ranges as units. */
export function moveNode(map, nodeId, up) {
  const node = map.nodes[nodeId];
  if (!node || nodeId === map.rootId || isSummary(node)) return false;
  const parent = map.nodes[node.parentId];
  if (!parent) return false;
  const sides = computeSides(map);
  const side = sides.get(node.id) ?? 'R';
  const line = visibleLine(map, parent.id, side, sides);
  const i = line.indexOf(nodeId);
  if (i < 0) return false;
  const direction = up ? -1 : 1;
  const ranges = [];
  for (const sid of parent.summaries) {
    const s = map.nodes[sid];
    if (s?.summaryOf) ranges.push(s.summaryOf);
  }
  for (const b of Object.values(map.boundaries)) if (b.parentId === parent.id) ranges.push(b.covers);

  let j = i + direction;
  let skipped = false;
  while (j >= 0 && j < line.length) {
    let skip = false;
    for (const r of ranges) {
      const hasNode = r.includes(nodeId);
      const hasOther = r.includes(line[j]);
      if (hasNode && !hasOther) return false; // cannot leave an enclosing range
      if (!hasNode && hasOther) skip = true; // move past a whole range
    }
    if (!skip) break;
    skipped = true;
    j += direction;
  }
  let target;
  if (j < 0 || j >= line.length) {
    if (!skipped) return false;
    target = up ? line[0] : line[line.length - 1];
  } else {
    target = line[j];
  }
  return insertRelative(map, parent.id, nodeId, target, up ? 'before' : 'after', sides);
}

/**
 * Move a boundary together with the consecutive siblings it covers. The run
 * stays inside enclosing summaries/boundaries and moves past unrelated ranges
 * as a whole, mirroring the keyboard rule for single topics.
 */
export function moveBoundary(map, boundaryId, up) {
  const boundary = map.boundaries[boundaryId];
  if (!boundary) return false;
  const parent = map.nodes[boundary.parentId];
  if (!parent) return false;
  const sides = computeSides(map);
  const first = boundary.covers.map(id => map.nodes[id]).find(Boolean);
  if (!first) return false;
  const side = sides.get(first.id) ?? first.side ?? 'R';
  const line = visibleLine(map, parent.id, side, sides);
  const memberFlags = line.map(id => boundary.covers.includes(id));
  const indexes = memberFlags.map((flag, index) => flag ? index : -1).filter(index => index >= 0);
  if (!indexes.length) return false;
  const from = Math.min(...indexes);
  const to = Math.max(...indexes);
  const group = new Set(line.slice(from, to + 1));
  const groupOrder = line.filter(id => group.has(id));
  const without = line.filter(id => !group.has(id));
  const direction = up ? -1 : 1;
  const ranges = [];
  for (const sid of parent.summaries) {
    const s = map.nodes[sid];
    if (s?.summaryOf) ranges.push(s.summaryOf);
  }
  for (const b of Object.values(map.boundaries)) {
    if (b.parentId === parent.id && b.id !== boundaryId) ranges.push(b.covers);
  }
  let j = direction < 0 ? from - 1 : to + 1;
  let skipped = false;
  while (j >= 0 && j < line.length) {
    const outside = line[j];
    let skip = false;
    for (const range of ranges) {
      const hasGroup = range.some(id => group.has(id));
      const hasOutside = range.includes(outside);
      if (hasGroup && !hasOutside) return false;
      if (!hasGroup && hasOutside) skip = true;
    }
    if (!skip) break;
    skipped = true;
    j += direction;
  }
  let newLine;
  if (j < 0 || j >= line.length) {
    if (!skipped) return false;
    newLine = direction < 0 ? [...groupOrder, ...without] : [...without, ...groupOrder];
  } else {
    const pos = without.indexOf(line[j]);
    if (pos < 0) return false;
    const at = direction > 0 ? pos + 1 : pos;
    newLine = [...without.slice(0, at), ...groupOrder, ...without.slice(at)];
  }
  if (parent.id === map.rootId) {
    const rightLine = side === 'R' ? newLine : visibleLine(map, parent.id, 'R', sides);
    const leftLine = side === 'L' ? newLine : visibleLine(map, parent.id, 'L', sides);
    rebuildRootOrder(parent, rightLine, leftLine);
  } else {
    parent.children = newLine;
  }
  return true;
}

/** Promote a topic toward the root, inserting it after its former parent. */
export function promote(map, nodeId) {
  const node = map.nodes[nodeId];
  if (!node || nodeId === map.rootId || isSummary(node)) return false;
  const parent = map.nodes[node.parentId];
  if (!parent || parent.id === map.rootId || isSummary(parent)) return false;
  const grandParent = map.nodes[parent.parentId];
  if (!grandParent) return false;
  const sides = computeSides(map);
  leaveParentRanges(map, parent.id, [nodeId]);
  parent.children = parent.children.filter(id => id !== nodeId);
  const wasMain = grandParent.id === map.rootId;
  if (wasMain) {
    node.parentId = grandParent.id;
    insertRelative(map, grandParent.id, nodeId, parent.id, 'after', sides);
  } else {
    node.parentId = grandParent.id;
    delete node.side;
    const at = grandParent.children.indexOf(parent.id);
    grandParent.children.splice(at + 1, 0, nodeId);
  }
  return true;
}

/** Demote a topic under its visual previous sibling. */
export function demote(map, nodeId) {
  const node = map.nodes[nodeId];
  if (!node || nodeId === map.rootId || isSummary(node) || isSummary(map.nodes[node.parentId])) return false;
  const parent = map.nodes[node.parentId];
  if (!parent) return false;
  const sides = computeSides(map);
  const side = sides.get(node.id) ?? 'R';
  const line = visibleLine(map, parent.id, side, sides);
  const i = line.indexOf(nodeId);
  if (i <= 0) return false;
  const target = map.nodes[line[i - 1]];
  if (!target || isSummary(target)) return false;
  leaveParentRanges(map, parent.id, [nodeId]);
  parent.children = parent.children.filter(id => id !== nodeId);
  target.folded = false;
  delete node.side;
  node.parentId = target.id;
  target.children.push(nodeId);
  return true;
}

export function rangeErrorSummary(map, ids) {
  const range = resolveSiblingRange(map, ids);
  if (!range) return 'notice.rangeInvalid';
  for (const sid of range.parent.summaries) {
    const s = map.nodes[sid];
    if (s?.summaryOf?.some(id => range.covers.includes(id))) return 'notice.summaryOverlap';
  }
  return null;
}

export function rangeErrorBoundary(map, ids) {
  const range = resolveSiblingRange(map, ids);
  if (!range) return 'notice.rangeInvalid';
  const covers = new Set(range.covers);
  for (const b of Object.values(map.boundaries)) {
    if (b.parentId !== range.parentId) continue;
    const inside = b.covers.every(id => covers.has(id));
    const around = range.covers.every(id => b.covers.includes(id));
    if (inside && around) return 'notice.boundaryExists';
    if (!inside && !around && b.covers.some(id => covers.has(id))) return 'notice.boundaryOverlap';
  }
  return null;
}

function resolveSiblingRange(map, ids) {
  const unique = [...new Set(ids ?? [])].map(id => map.nodes[id]).filter(Boolean);
  if (!unique.length) return null;
  const parentId = unique[0].parentId;
  if (!parentId || unique.some(n => n.parentId !== parentId || isSummary(n))) return null;
  const sides = computeSides(map);
  const side = sides.get(unique[0].id);
  if (!side || unique.some(n => sides.get(n.id) !== side)) return null;
  const parent = map.nodes[parentId];
  const line = visibleLine(map, parentId, side, sides);
  const idx = unique.map(n => line.indexOf(n.id)).filter(i => i >= 0);
  if (!idx.length) return null;
  return { parentId, parent, side, line, covers: line.slice(Math.min(...idx), Math.max(...idx) + 1) };
}

/** Add a summary spanning one or more siblings and everything between them. */
export function createSummary(map, ids, text = 'Summary') {
  const error = rangeErrorSummary(map, ids);
  if (error) return { error };
  const range = resolveSiblingRange(map, ids);
  const summary = makeNode({
    parentId: range.parentId,
    text,
    summaryOf: range.covers,
    side: range.parentId === map.rootId ? range.side : undefined,
  });
  map.nodes[summary.id] = summary;
  range.parent.summaries.push(summary.id);
  range.parent.folded = false;
  return { id: summary.id };
}

/** Add a boundary around one or more siblings and everything between them. */
export function createBoundary(map, ids, title = 'Boundary') {
  const error = rangeErrorBoundary(map, ids);
  if (error) return { error };
  const range = resolveSiblingRange(map, ids);
  const id = newId('b');
  map.boundaries[id] = { id, parentId: range.parentId, title, covers: range.covers };
  return { id };
}

/** Create a labeled relationship between two topics. */
export function createRelation(map, from, to, label = 'relates to') {
  if (!map.nodes[from] || !map.nodes[to] || from === to) return { error: 'notice.relationInvalid' };
  if (Object.values(map.relations).some(r => r.from === from && r.to === to)) {
    return { error: 'notice.relationExists' };
  }
  const id = newId('r');
  map.relations[id] = { id, from, to, label, bend: 0.2 };
  return { id };
}

export function duplicateNode(map, nodeId, newParentId = map.nodes[nodeId]?.parentId, insertAfter = true) {
  const source = map.nodes[nodeId];
  if (!source) return null;
  if (nodeId === map.rootId) return null;
  if (isSummary(source)) return null;
  const newParent = map.nodes[newParentId];
  if (!newParent) return null;
  const ids = subtreeIds(map, nodeId);
  const mapping = new Map(ids.map(id => [id, newId(map.nodes[id]?.summaryOf ? 's' : 'n')]));
  const copies = {};
  for (const id of ids) {
    const src = map.nodes[id];
    const copy = clone(src);
    copy.id = mapping.get(id);
    copy.parentId = id === nodeId ? newParentId : mapping.get(src.parentId);
    copy.children = src.children.map(cid => mapping.get(cid)).filter(Boolean);
    copy.summaries = src.summaries.map(sid => mapping.get(sid)).filter(Boolean);
    if (src.summaryOf) {
      copy.summaryOf = src.summaryOf.map(cid => mapping.get(cid)).filter(Boolean);
    }
    copies[copy.id] = copy;
  }
  const topCopyId = mapping.get(nodeId);
  if (!topCopyId) return null;
  Object.assign(map.nodes, copies);
  // Clone boundaries owned by copied nodes.
  for (const b of Object.values(map.boundaries)) {
    if (!mapping.has(b.parentId)) continue;
    const covers = b.covers.map(id => mapping.get(id)).filter(Boolean);
    if (!covers.length) continue;
    const bid = newId('b');
    map.boundaries[bid] = { id: bid, parentId: mapping.get(b.parentId), title: b.title, covers };
  }
  // Drop summaries whose copied span was entirely outside the copy.
  for (const copy of Object.values(copies)) {
    if (copy.summaryOf && !copy.summaryOf.length) removeNode(map, copy.id);
  }
  if (!map.nodes[topCopyId]) return null;
  const parent = map.nodes[newParentId];
  if (!insertAfter) {
    parent.children.push(topCopyId);
  } else if (insertRelative(map, newParentId, topCopyId, nodeId, 'after', computeSides(map))) {
    // inserted
  } else {
    parent.children.push(topCopyId);
  }
  return topCopyId;
}

/**
 * Drag and drop.
 * target = { type: 'onto', id } makes the dragged topic a child of id.
 * target = { type: 'position', id, place: 'before' | 'after' } reorders.
 * target = { type: 'offset', dx, dy } stores a manual move.
 * A root "onto" target may carry side: 'L' | 'R' for free maps.
 */
export function dropNode(map, nodeId, target) {
  const node = map.nodes[nodeId];
  if (!node || nodeId === map.rootId || isSummary(node) || !target) return false;
  if (target.type === 'offset') {
    node.offset = { x: (node.offset?.x ?? 0) + target.dx, y: (node.offset?.y ?? 0) + target.dy };
    return !!(target.dx || target.dy);
  }
  const oldParent = map.nodes[node.parentId];
  if (!oldParent) return false;
  const descendants = new Set(subtreeIds(map, nodeId));

  if (target.type === 'onto') {
    const dest = map.nodes[target.id];
    if (!dest || descendants.has(dest.id)) return false;
    const sides = computeSides(map);
    const oldSide = sides.get(nodeId) ?? node.side ?? 'R';
    leaveParentRanges(map, oldParent.id, [nodeId]);
    oldParent.children = oldParent.children.filter(id => id !== nodeId);
    if (dest.id === map.rootId) {
      let side = target.side ?? oldSide;
      if (structureOf(map) === 'right') side = 'R';
      if (structureOf(map) === 'left') side = 'L';
      node.parentId = map.rootId;
      appendAsMain(map, nodeId, side);
    } else {
      delete node.side;
      node.parentId = dest.id;
      dest.folded = false;
      dest.children.push(nodeId);
    }
    return true;
  }

  if (target.type === 'position') {
    const destNode = map.nodes[target.id];
    if (!destNode || descendants.has(destNode.id) || target.id === nodeId || isSummary(destNode)) return false;
    const destParent = map.nodes[destNode.parentId];
    if (!destParent) return false;
    const place = target.place === 'before' ? 'before' : 'after';
    const sameParent = destParent.id === oldParent.id;
    if (sameParent) {
      // Stay in the ranges shared with the target; otherwise dragging takes the topic out.
      const groups = [];
      for (const sid of destParent.summaries) {
        const s = map.nodes[sid];
        if (s?.summaryOf?.includes(nodeId)) groups.push(s.summaryOf);
      }
      for (const b of Object.values(map.boundaries)) {
        if (b.parentId === destParent.id && b.covers.includes(nodeId)) groups.push(b.covers);
      }
      if (groups.some(g => !g.includes(target.id))) leaveParentRanges(map, destParent.id, [nodeId]);
      return insertRelative(map, destParent.id, nodeId, target.id, place);
    }
    leaveParentRanges(map, oldParent.id, [nodeId]);
    oldParent.children = oldParent.children.filter(id => id !== nodeId);
    node.parentId = destParent.id;
    if (destParent.id === map.rootId) {
      const sides = computeSides(map);
      const destSide = sides.get(destNode.id) ?? 'R';
      node.side = destSide;
      const rightLine = visibleLine(map, map.rootId, 'R', sides).filter(id => id !== nodeId);
      const leftLine = visibleLine(map, map.rootId, 'L', sides).filter(id => id !== nodeId);
      const line = destSide === 'R' ? rightLine : leftLine;
      const idx = line.indexOf(target.id);
      if (idx < 0) return false;
      line.splice(place === 'before' ? idx : idx + 1, 0, nodeId);
      rebuildRootOrder(map.nodes[map.rootId], rightLine, leftLine);
    } else {
      delete node.side;
      const idx = destParent.children.indexOf(target.id);
      if (idx < 0) return false;
      destParent.children.splice(place === 'before' ? idx : idx + 1, 0, nodeId);
    }
    return true;
  }
  return false;
}

/** Structure branch that owns a topic, for palette lookup. */
export function branchIndexOf(map, nodeId, sides = computeSides(map)) {
  let current = map.nodes[nodeId];
  const seen = new Set();
  while (current) {
    if (seen.has(current.id)) break;
    seen.add(current.id);
    if (current.id === map.rootId) return -1;
    if (current.summaryOf) {
      if (current.parentId === map.rootId) {
        const cover = current.summaryOf.map(id => map.nodes[id]).find(n => n && n.parentId === map.rootId);
        if (cover) {
          current = cover;
          continue;
        }
        return 0;
      }
      current = map.nodes[current.parentId];
      continue;
    }
    if (current.parentId === map.rootId) {
      const index = map.nodes[map.rootId].children.indexOf(current.id);
      return index < 0 ? 0 : index % MAX_BRANCHES;
    }
    if (!current.parentId) break;
    current = map.nodes[current.parentId];
  }
  return 0;
}

/** Build the pure-layout tree shape from a native map. */
export function toLayoutTree(map) {
  const sides = computeSides(map);
  const boundariesByParent = new Map();
  for (const b of Object.values(map.boundaries)) {
    if (!boundariesByParent.has(b.parentId)) boundariesByParent.set(b.parentId, []);
    boundariesByParent.get(b.parentId).push({ id: b.id, covers: [...b.covers] });
  }
  const build = id => {
    const node = map.nodes[id];
    if (!node) return null;
    const hasChildren = node.children.some(cid => map.nodes[cid]) || node.summaries.some(sid => map.nodes[sid]);
    const folded = node.folded && hasChildren;
    const result = {
      id: node.id,
      side: sides.get(node.id) ?? null,
      folded,
      children: [],
      summaries: [],
      boundaries: [],
    };
    if (!isSummary(node) && node.callout?.trim()) result.callout = `callout:${node.id}`;
    if (!folded) {
      result.children = node.children.map(build).filter(Boolean);
      for (const sid of node.summaries) {
        const summary = map.nodes[sid];
        if (!summary) continue;
        const subtree = build(sid);
        if (subtree) result.summaries.push({ node: subtree, covers: [...(summary.summaryOf ?? [])] });
      }
      result.boundaries = boundariesByParent.get(node.id) ?? [];
    }
    return result;
  };
  return { tree: build(map.rootId), sides };
}

/** Convert a topic subtree (or the whole map) into a Markdown outline tree. */
export function mapToOutline(map, nodeId = map.rootId) {
  const build = id => {
    const node = map.nodes[id];
    if (!node) return null;
    const item = { text: node.text, children: node.children.map(build).filter(Boolean) };
    if (node.note?.trim()) item.note = node.note;
    return item;
  };
  const item = build(nodeId);
  return item ? [item] : [];
}

export function mapToMarkdown(map, nodeId = map.rootId) {
  return toMarkdown(mapToOutline(map, nodeId));
}

/** Insert parsed outline items as children of parentId. */
export function applyOutline(map, parentId, items) {
  const parent = map.nodes[parentId];
  if (!parent) return [];
  const created = [];
  const add = (pId, item) => {
    const id = addChild(map, pId, item.text || 'Topic');
    if (!id) return;
    if (item.note) setNote(map, id, item.note);
    created.push(id);
    for (const child of item.children ?? []) add(id, child);
  };
  for (const item of items) add(parentId, item);
  parent.folded = false;
  return created;
}

export function createMapFromOutline(title, items, options = {}) {
  const map = createMap({ ...options, title, rootText: 'Central topic' });
  const root = map.nodes[map.rootId];
  if (items.length === 1) {
    root.text = items[0].text || 'Central topic';
    if (items[0].note) root.note = items[0].note;
    applyOutline(map, root.id, items[0].children ?? []);
  } else if (items.length > 1) {
    root.text = options.rootText ?? title ?? 'Central topic';
    applyOutline(map, root.id, items);
  } else if (options.rootText) {
    root.text = options.rootText;
  }
  return map;
}

export function outlineFromClipboard(text, rootText = 'Central topic') {
  return parseOutline(text);
}

/** Counts used by the inspector and library cards. */
export function statsOf(map) {
  const nodes = Object.values(map.nodes);
  return {
    topics: nodes.filter(n => !isSummary(n)).length,
    summaries: nodes.filter(isSummary).length,
    boundaries: Object.keys(map.boundaries).length,
    relations: Object.keys(map.relations).length,
    notes: nodes.filter(n => n.note?.trim()).length,
    highlighted: nodes.filter(n => n.highlighted).length,
    collapsed: nodes.filter(n => n.folded).length,
  };
}

/** Lower-cased text used by the library search. */
export function searchableText(map) {
  return [map.title, ...Object.values(map.nodes).map(n => `${n.text}\n${n.note ?? ''}\n${n.callout ?? ''}`)]
    .join('\n')
    .toLowerCase();
}
