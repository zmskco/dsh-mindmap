import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addChild, addSibling, applyOutline, branchIndexOf, clone, computeSides, createBoundary, createMap,
  createMapFromOutline, createRelation, createSummary, deleteSelection, demote, dropNode, duplicateNode,
  hiddenCount, isSummary, mapToMarkdown, mapToOutline, moveBoundary, moveNode, newId, promote, removeNode, setCallout,
  setNodeText, setNote, statsOf, structureOf, subtreeIds, toLayoutTree, toggleFold, toggleHighlight, visibleLine,
} from '../src/model.js';
import { computeLayout } from '../src/layout.js';
import { measureMap } from '../src/measure.js';
import { parseOutline } from '../src/outline.js';

function sample() {
  const map = createMap({ title: 'Sample', rootText: 'Root' });
  const a = addChild(map, map.rootId, 'A');
  const b = addChild(map, map.rootId, 'B');
  const c = addChild(map, map.rootId, 'C');
  const a1 = addChild(map, a, 'A1');
  const a2 = addChild(map, a, 'A2');
  const a3 = addChild(map, a, 'A3');
  return { map, root: map.rootId, a, b, c, a1, a2, a3 };
}

test('new maps have one root and three mains split 2/1 by the balanced rule', () => {
  const { map, root, a, b, c, a1 } = sample();
  assert.equal(structureOf(map), 'balanced');
  assert.equal(map.rootId, root);
  assert.equal(map.nodes[root].parentId, null);
  const sides = computeSides(map);
  assert.equal(sides.get(root), null);
  assert.deepEqual([a, b, c].map(id => sides.get(id)), ['R', 'R', 'L']);
  assert.equal(sides.get(a1), 'R');
  assert.equal(sides.get(c), 'L');
  assert.equal(visibleLine(map, root, 'R').length, 2);
  assert.equal(visibleLine(map, root, 'L').length, 1);
});

test('every descendant of a left-side main topic inherits the left side', () => {
  const { map, a, c } = sample();
  const c1 = addChild(map, c, 'C1');
  const c1a = addChild(map, c1, 'C1a');
  const c2 = addChild(map, c, 'C2');
  const sides = computeSides(map);
  assert.equal(sides.get(c), 'L');
  assert.equal(sides.get(c1), 'L');
  assert.equal(sides.get(c1a), 'L');
  assert.equal(sides.get(c2), 'L');
  // Right-side descendants keep behaving as before.
  assert.equal(sides.get(a), 'R');
  assert.equal(sides.get(map.nodes[a].children[0]), 'R');
  // The layout tree and connector metadata must agree on the side.
  const tree = toLayoutTree(map);
  assert.equal(tree.tree.children.find(child => child.id === c).children[0].side, 'L');
  assert.equal(tree.sides.get(c1a), 'L');
});

test('one-sided structures force every main topic to their side while keeping stored sides', () => {
  const { map, a, b, c } = sample();
  map.structure = 'right';
  let sides = computeSides(map);
  assert.deepEqual([a, b, c].map(id => sides.get(id)), ['R', 'R', 'R']);
  map.structure = 'left';
  sides = computeSides(map);
  assert.deepEqual([a, b, c].map(id => sides.get(id)), ['L', 'L', 'L']);
  map.structure = 'free';
  sides = computeSides(map);
  // New main topics got their stored side as they were added: R, L, R.
  assert.deepEqual([a, b, c].map(id => sides.get(id)), ['R', 'L', 'R']);
});

test('balanced splitting never cuts a boundary or summary range', () => {
  const map = createMap({ rootText: 'Root', structure: 'free' });
  const ids = ['A', 'B', 'C', 'D'].map(text => addChild(map, map.rootId, text));
  map.nodes[ids[0]].side = 'R';
  map.nodes[ids[1]].side = 'R';
  map.nodes[ids[2]].side = 'R';
  map.nodes[ids[3]].side = 'L';
  const boundary = createBoundary(map, [ids[1], ids[2]], 'Frame');
  map.structure = 'balanced';
  const sides = computeSides(map);
  assert.deepEqual(ids.map(id => sides.get(id)), ['R', 'R', 'R', 'L']);
  assert.deepEqual(map.boundaries[boundary.id].covers, [ids[1], ids[2]]);
  const summary = createSummary(map, [ids[1], ids[2]], 'Summary');
  assert.ok(summary.id);
  const overlap = createSummary(map, [ids[0], ids[1]], 'Overlap');
  assert.equal(overlap.error, 'notice.summaryOverlap');
});

test('adding siblings follows visual order on both sides and joins enclosing ranges', () => {
  const { map, root, a, b, c, a1, a2, a3 } = sample();
  const above = addSibling(map, a, true);
  assert.deepEqual(visibleLine(map, root, 'R').map(id => map.nodes[id].text), ['New topic', 'A']);
  assert.equal(map.nodes[above].parentId, root);
  const belowLeft = addSibling(map, c, false);
  assert.deepEqual(visibleLine(map, root, 'L').map(id => map.nodes[id].text), ['C', 'New topic']);
  assert.equal(computeSides(map).get(belowLeft), 'L');

  const summary = createSummary(map, [a1, a2], 'Group');
  const boundary = createBoundary(map, [a2, a3], 'Frame');
  const joined = addSibling(map, a2, false);
  assert.equal(map.nodes[summary.id].summaryOf.includes(joined), true);
  assert.equal(map.boundaries[boundary.id].covers.includes(joined), true);
});

test('root Enter adds a child, summaries have no siblings and missing nodes are harmless', () => {
  const { map, root, a } = sample();
  const summary = createSummary(map, [a], 'S');
  const id = addSibling(map, root);
  assert.equal(map.nodes[id].parentId, root);
  assert.equal(addSibling(map, summary.id), null);
  assert.equal(addChild(map, 'missing'), null);
  assert.equal(toggleFold(map, 'missing'), false);
});

test('generated ids are unique', () => {
  const ids = new Set(Array.from({ length: 500 }, () => newId('x')));
  assert.equal(ids.size, 500);
});

test('ranges are created over consecutive siblings and overlaps are rejected', () => {
  const { map, a1, a2, a3 } = sample();
  const first = createSummary(map, [a1, a3], 'All');
  assert.ok(first.id);
  assert.deepEqual(map.nodes[first.id].summaryOf, [a1, a2, a3]);
  const overlapping = createSummary(map, [a1], 'Again');
  assert.equal(overlapping.error, 'notice.summaryOverlap');
  const s2 = createSummary(map, [], 'Empty');
  assert.equal(s2.error, 'notice.rangeInvalid');

  const boundary = createBoundary(map, [a1, a2], 'Frame');
  assert.ok(boundary.id);
  const duplicate = createBoundary(map, [a1, a2], 'Duplicate');
  assert.equal(duplicate.error, 'notice.boundaryExists');
  const partial = createBoundary(map, [a2, a3], 'Partial');
  assert.equal(partial.error, 'notice.boundaryOverlap');
  const sibling = createBoundary(map, [map.rootId], 'Root');
  assert.equal(sibling.error, 'notice.rangeInvalid');
});

test('deleting topics cleans subtrees, summaries, boundaries and their relationships', () => {
  const { map, a, a1, a2, a3, b, c } = sample();
  const summary = createSummary(map, [a1, a2], 'S');
  const boundary = createBoundary(map, [a1, a2, a3], 'F');
  const rel1 = createRelation(map, b, a, 'links');
  const rel2 = createRelation(map, c, a1, 'points');
  assert.equal(map.nodes[a].children.length, 3);
  assert.equal(removeNode(map, a1), true);
  assert.deepEqual(map.nodes[summary.id].summaryOf, [a2]);
  assert.deepEqual(map.boundaries[boundary.id].covers, [a2, a3]);
  assert.equal(map.relations[rel1.id].from, b);
  assert.equal(map.relations[rel2.id], undefined);
  assert.equal(removeNode(map, a2), true);
  assert.equal(map.nodes[summary.id], undefined);
  assert.deepEqual(map.boundaries[boundary.id].covers, [a3]);
  assert.equal(removeNode(map, b), true);
  assert.equal(map.relations[rel1.id], undefined);
  assert.equal(removeNode(map, map.rootId), false);
});

test('deleteSelection removes boundaries and relations without touching their topics', () => {
  const { map, a1, a2 } = sample();
  const boundary = createBoundary(map, [a1, a2], 'F');
  const rel = createRelation(map, a1, a2, 'R');
  assert.equal(deleteSelection(map, { kind: 'boundary', id: boundary.id }), true);
  assert.equal(map.nodes[a1].parentId !== null, true);
  assert.equal(deleteSelection(map, { kind: 'relation', id: rel.id }), true);
  assert.notEqual(map.nodes[a2], undefined);
  assert.equal(deleteSelection(map, { kind: 'topic', id: map.rootId }), false);
  assert.equal(deleteSelection(map, { kind: 'nope', id: 'x' }), false);
});

test('moving siblings respects ranges as protected units', () => {
  const map = createMap({ rootText: 'Root' });
  const m = addChild(map, map.rootId, 'M');
  const a = addChild(map, m, 'A');
  const b = addChild(map, m, 'B');
  const c = addChild(map, m, 'C');
  const s = createSummary(map, [a, b], 'S');
  const line = () => visibleLine(map, m, 'R').map(id => map.nodes[id].text);
  assert.deepEqual(line(), ['A', 'B', 'C']);
  assert.equal(moveNode(map, c, true), true);
  assert.deepEqual(line(), ['C', 'A', 'B']);
  assert.equal(moveNode(map, a, false), true);
  assert.deepEqual(line(), ['C', 'B', 'A']);
  assert.equal(moveNode(map, a, false), false);
  assert.equal(moveNode(map, c, true), false);
  assert.equal(moveNode(map, map.rootId, true), false);
  assert.equal(map.nodes[s.id].summaryOf.includes(a), true);
});

test('balanced left reordering stays within the left line', () => {
  const { map, root, a, b, c } = sample();
  const d = addChild(map, root, 'D');
  // A, B on the right; C, D on the left. Top-to-bottom visual order is D, C.
  assert.deepEqual(visibleLine(map, root, 'L').map(id => map.nodes[id].text), ['D', 'C']);
  assert.equal(moveNode(map, c, true), true);
  assert.deepEqual(visibleLine(map, root, 'L').map(id => map.nodes[id].text), ['C', 'D']);
  assert.deepEqual(computeSides(map).get(a), 'R');
  assert.deepEqual(computeSides(map).get(d), 'L');
  assert.ok(b);
});

test('boundaries move with their topics and stay inside enclosing ranges', () => {
  const map = createMap({ rootText: 'Root' });
  const m = addChild(map, map.rootId, 'M');
  const a = addChild(map, m, 'A');
  const b = addChild(map, m, 'B');
  const c = addChild(map, m, 'C');
  const summary = createSummary(map, [a, b], 'S');
  const boundary = createBoundary(map, [b], 'F');
  const line = () => visibleLine(map, m, 'R').map(id => map.nodes[id].text);
  assert.deepEqual(line(), ['A', 'B', 'C']);
  assert.equal(moveBoundary(map, boundary.id, false), false);
  assert.equal(moveBoundary(map, boundary.id, true), true);
  assert.deepEqual(line(), ['B', 'A', 'C']);
  assert.equal(moveBoundary(map, boundary.id, false), true);
  assert.deepEqual(line(), ['A', 'B', 'C']);
  assert.ok(summary.id);

  const other = createMap({ rootText: 'Root' });
  const parent = addChild(other, other.rootId, 'M');
  ['A', 'B', 'C', 'D'].forEach(text => addChild(other, parent, text));
  const kids = other.nodes[parent].children;
  const moving = createBoundary(other, [kids[1]], 'Moving');
  const later = createBoundary(other, [kids[2], kids[3]], 'Later');
  assert.equal(moveBoundary(other, moving.id, false), true);
  assert.deepEqual(other.nodes[parent].children.map(id => other.nodes[id].text), ['A', 'C', 'D', 'B']);
  assert.deepEqual(other.boundaries[later.id].covers, [kids[2], kids[3]]);
  assert.equal(moveBoundary(other, moving.id, false), false);
});

test('promote and demote move whole subtrees and update membership', () => {
  const { map, root, a, a1, a2, a3, b } = sample();
  const summary = createSummary(map, [a1, a2], 'S');
  const boundary = createBoundary(map, [a1, a2], 'F');
  assert.equal(promote(map, a1), true);
  assert.equal(map.nodes[a1].parentId, root);
  assert.equal(map.nodes[a1].side, 'R');
  assert.deepEqual(map.nodes[summary.id].summaryOf, [a2]);
  assert.deepEqual(map.boundaries[boundary.id].covers, [a2]);
  const childOfA1 = addChild(map, a1, 'Sub');
  assert.equal(demote(map, a1), true);
  assert.equal(map.nodes[a1].parentId, a);
  assert.equal(map.nodes[childOfA1].parentId, a1);
  assert.equal(promote(map, a), false);
  assert.equal(demote(map, a), false);
  assert.ok(b);
});

test('dropping supports reparenting, sibling placement, root promotion and manual offsets', () => {
  const { map, root, a, b, c, a1, a2 } = sample();
  assert.equal(dropNode(map, c, { type: 'onto', id: a }), true);
  assert.equal(map.nodes[c].parentId, a);
  assert.equal(map.nodes[c].side, undefined);
  assert.equal(dropNode(map, b, { type: 'position', id: a2, place: 'before' }), true);
  assert.equal(map.nodes[b].parentId, a);
  assert.deepEqual(map.nodes[a].children.map(id => map.nodes[id].text), ['A1', 'B', 'A2', 'A3', 'C']);
  assert.equal(dropNode(map, a1, { type: 'onto', id: a1 }), false);
  assert.equal(dropNode(map, a, { type: 'onto', id: a1 }), false);
  assert.equal(dropNode(map, b, { type: 'onto', id: root, side: 'L' }), true);
  assert.equal(map.nodes[b].parentId, root);
  assert.equal(computeSides(map).get(b), 'L');
  assert.equal(dropNode(map, b, { type: 'offset', dx: 10, dy: 15 }), true);
  assert.deepEqual(map.nodes[b].offset, { x: 10, y: 15 });
  assert.equal(dropNode(map, b, { type: 'offset', dx: 0, dy: 0 }), false);
  assert.equal(dropNode(map, b, { type: 'bogus' }), false);
});

test('fold and highlight rules protect the root and summaries', () => {
  const { map, root, a, a1, a2 } = sample();
  assert.equal(toggleFold(map, a), true);
  assert.equal(map.nodes[a].folded, true);
  assert.equal(hiddenCount(map, a), 3);
  assert.equal(toggleFold(map, a), true);
  assert.equal(map.nodes[a].folded, false);
  assert.equal(toggleFold(map, a1), false);
  const summary = createSummary(map, [a1, a2], 'S');
  assert.equal(toggleFold(map, summary.id), false);
  assert.equal(toggleHighlight(map, root), false);
  assert.equal(toggleHighlight(map, summary.id), false);
  assert.equal(toggleHighlight(map, a), true);
  assert.equal(map.nodes[a].highlighted, true);
  assert.equal(toggleFold(map, root), true);
  assert.equal(map.nodes[root].folded, true);
  const layout = measureMap(map).layout;
  assert.equal(layout.boxes.has(root), true);
  assert.equal(layout.boxes.has(a), false);
  assert.equal(layout.boxes.has(summary.id), false);
});

test('duplication clones subtrees, summaries, boundaries, notes and callouts with fresh ids', () => {
  const { map, a, a1, a2 } = sample();
  setNote(map, a, 'a note');
  setCallout(map, a, 'a callout');
  toggleHighlight(map, a);
  const summary = createSummary(map, [a1, a2], 'S');
  const boundary = createBoundary(map, [a1, a2], 'F');
  const beforeNodes = Object.keys(map.nodes).length;
  const copyId = duplicateNode(map, a);
  assert.ok(copyId && copyId !== a);
  const copiedIds = subtreeIds(map, copyId);
  const copy = map.nodes[copyId];
  assert.equal(copy.text, 'A');
  assert.equal(copy.note, 'a note');
  assert.equal(copy.callout, 'a callout');
  assert.equal(copy.highlighted, true);
  assert.equal(copy.children.length, 3);
  assert.equal(map.nodes[copy.children[0]].parentId, copyId);
  for (const id of [copyId, ...subtreeIds(map, copyId)]) assert.ok(!subtreeIds(map, a).includes(id));
  assert.equal(Object.keys(map.nodes).length, beforeNodes + copiedIds.length);
  assert.equal(Object.keys(map.boundaries).length, 2);
  const copiedSummary = Object.values(map.nodes).find(n => n.summaryOf && n.parentId === copyId);
  assert.ok(copiedSummary);
  assert.deepEqual(new Set(copiedSummary.summaryOf), new Set(copy.children.slice(0, 2)));
  assert.equal(duplicateNode(map, map.rootId), null);
  assert.equal(duplicateNode(map, summary.id), null);
  assert.ok(boundary.id);
});

test('deeper summaries and boundaries keep their own spans when duplicating', () => {
  const map = createMap({ rootText: 'Root' });
  const a = addChild(map, map.rootId, 'A');
  const b = addChild(map, a, 'B');
  const c = addChild(map, a, 'C');
  const summary = createSummary(map, [b, c], 'S');
  const copy = duplicateNode(map, a);
  const copiedSummary = Object.values(map.nodes).find(n => n.summaryOf && n.parentId === copy && n.id !== summary.id);
  assert.ok(copiedSummary);
  assert.equal(copiedSummary.summaryOf.length, 2);
  assert.deepEqual(new Set(copiedSummary.summaryOf), new Set(map.nodes[copy].children));
});

test('relations validate their endpoints and duplicates', () => {
  const { map, a, b } = sample();
  assert.equal(createRelation(map, a, a).error, 'notice.relationInvalid');
  assert.equal(createRelation(map, a, 'missing').error, 'notice.relationInvalid');
  const ok = createRelation(map, a, b, 'to b');
  assert.ok(ok.id);
  assert.equal(createRelation(map, a, b, 'again').error, 'notice.relationExists');
  assert.equal(map.relations[ok.id].label, 'to b');
});

test('editing helpers change text, notes and callouts', () => {
  const { map, a } = sample();
  assert.equal(setNodeText(map, a, 'Changed'), true);
  assert.equal(map.nodes[a].text, 'Changed');
  assert.equal(setNote(map, a, 'n'), true);
  assert.equal(map.nodes[a].note, 'n');
  assert.equal(setCallout(map, a, 'c'), true);
  assert.equal(map.nodes[a].callout, 'c');
  assert.equal(setNodeText(map, 'missing', 'x'), false);
  const summary = createSummary(map, [a], 'S');
  assert.equal(setCallout(map, summary.id, 'no'), false);
  assert.equal(isSummary(map.nodes[summary.id]), true);
});

test('layout tree mirrors visible nodes, summaries, boundaries and callouts', () => {
  const { map, root, a, a1, a2, b, c } = sample();
  setCallout(map, a, 'Think');
  const summary = createSummary(map, [a1, a2], 'S');
  const boundary = createBoundary(map, [a1, a2], 'F');
  const rel = createRelation(map, c, b, 'cross');
  const { tree } = toLayoutTree(map);
  assert.equal(tree.id, root);
  assert.equal(tree.callout, undefined);
  const mainA = tree.children.find(n => n.id === a);
  assert.equal(mainA.callout, `callout:${a}`);
  assert.equal(mainA.summaries.length, 1);
  assert.equal(mainA.summaries[0].node.id, summary.id);
  assert.deepEqual(mainA.summaries[0].covers, [a1, a2]);
  assert.deepEqual(mainA.boundaries, [{ id: boundary.id, covers: [a1, a2] }]);
  const measured = measureMap(map);
  for (const id of [root, a, a1, a2, b, c, summary.id]) assert.equal(measured.layout.boxes.has(id), true);
  assert.equal(measured.layout.boxes.has(boundary.id), false);
  assert.equal(measured.layout.boundaries.get(boundary.id).frame.w > 0, true);
  assert.equal(measured.layout.callouts.has(a), true);
  assert.ok(measured.bounds.w > 0 && measured.bounds.h > 0);
  assert.equal(branchIndexOf(map, a1, measured.sides), 0);
  assert.ok(rel.id);
});

test('markdown outlines round-trip and apply as subtrees', () => {
  const { map, root, a } = sample();
  setNote(map, a, 'context');
  const md = mapToMarkdown(map);
  assert.match(md, /^- Root\n\t- A\n\t  > context/m);
  const parsed = parseOutline(md);
  assert.equal(parsed[0].children[0].note, 'context');
  const created = applyOutline(map, a, [{ text: 'Imported', note: 'n', children: [{ text: 'Child', children: [] }] }]);
  assert.equal(created.length, 2);
  assert.equal(map.nodes[created[1]].parentId, created[0]);
  assert.equal(map.nodes[created[0]].note, 'n');
  const fresh = createMapFromOutline('Outline', parsed, { theme: 'forest' });
  assert.equal(fresh.title, 'Outline');
  assert.equal(fresh.nodes[fresh.rootId].text, 'Root');
  assert.equal(fresh.theme, 'forest');
  assert.equal(mapToOutline(fresh)[0].children[0].text, 'A');
});

test('stats describe the native map', () => {
  const { map, root, a, a1, a2, a3, b } = sample();
  setNote(map, a, 'note');
  setNote(map, b, 'note 2');
  setNote(map, a1, 'note 3');
  setNote(map, a2, 'note 4');
  setNote(map, a3, 'note 5');
  toggleHighlight(map, a);
  createSummary(map, [a1, a2], 'S');
  createBoundary(map, [a1, a2], 'F');
  createRelation(map, root, b, 'R');
  const stats = statsOf(map);
  assert.deepEqual(stats, { topics: 7, summaries: 1, boundaries: 1, relations: 1, notes: 5, highlighted: 1, collapsed: 0 });
});
