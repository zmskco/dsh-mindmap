import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOUNDARY_PAD, BRACE_GAP, BRACE_W, CALLOUT_GAP, H_GAP, RELATION_GAP, ROOT_H_GAP, SUMMARY_GAP,
  TITLE_INSET, TITLE_OVERLAP, V_GAP, boundsOfLayout, bracePoints, calloutBox, computeLayout, dropsOnto,
  edgePath, edgePoints, edgeSides, findFreeSpot, fitViewport, relationBend, relationPoints, revealViewport, tailPoints,
} from '../src/layout.js';

const node = (id, side, children = []) => ({ id, side, children });
const size = () => ({ w: 100, h: 40 });
const zero = () => ({ x: 0, y: 0 });

test('children stack vertically, center on their parent and mirror on the left', () => {
  const root = node('r', null, [
    node('a', 'R', [node('a1', 'R'), node('a2', 'R')]),
    node('l', 'L', [node('l1', 'L')]),
  ]);
  const layout = computeLayout(root, size, zero, { x: 0, y: 0 });
  const b = layout.boxes;
  assert.deepEqual(b.get('r'), { x: -50, y: -20, w: 100, h: 40 });
  const a = b.get('a');
  assert.equal(a.x, 50 + ROOT_H_GAP);
  assert.equal(a.y + a.h / 2, 0);
  assert.equal(b.get('a1').x, a.x + a.w + H_GAP);
  assert.equal(b.get('a2').y - (b.get('a1').y + 40), V_GAP);
  assert.equal(b.get('l').x + 100, -50 - ROOT_H_GAP);
  assert.equal(b.get('l1').x + 100, b.get('l').x - H_GAP);
});

test('summary braces sit beyond the covered subtrees and summaries follow them', () => {
  const sum = node('s', 'R');
  const a = node('a', 'R', [node('a1', 'R'), node('a2', 'R'), node('a3', 'R')]);
  a.summaries = [{ node: sum, covers: ['a1', 'a2'] }];
  const layout = computeLayout(node('r', null, [a]), size, zero, { x: 0, y: 0 });
  const a1 = layout.boxes.get('a1');
  const a2 = layout.boxes.get('a2');
  assert.deepEqual(layout.braces.get('s'), { x: a1.x + 100 + BRACE_GAP, y: a1.y, w: BRACE_W, h: a2.y + 40 - a1.y, side: 'R' });
  assert.equal(layout.boxes.get('s').x, layout.braces.get('s').x + BRACE_W + SUMMARY_GAP);
  assert.equal(layout.boxes.get('a3').y - (a2.y + 40), V_GAP);
});

test('boundaries reserve title room and frame enclosed subtrees', () => {
  const a = node('a', 'R', [node('a1', 'R', [node('a1x', 'R')]), node('a2', 'R'), node('a3', 'R')]);
  a.boundaries = [{ id: 'b', covers: ['a1', 'a2'] }];
  const sizes = id => id === 'b' ? { w: 60, h: 24 } : { w: 100, h: 40 };
  const layout = computeLayout(node('r', null, [a]), sizes, zero, { x: 0, y: 0 });
  const { frame, title } = layout.boundaries.get('b');
  const a1 = layout.boxes.get('a1');
  const a1x = layout.boxes.get('a1x');
  const a2 = layout.boxes.get('a2');
  assert.equal(frame.x, a1.x - BOUNDARY_PAD);
  assert.equal(frame.x + frame.w, a1x.x + 100 + BOUNDARY_PAD);
  assert.equal(frame.y, a1.y - BOUNDARY_PAD);
  assert.equal(frame.y + frame.h, a2.y + 40 + BOUNDARY_PAD);
  assert.deepEqual(title, { x: frame.x + TITLE_INSET, y: frame.y - 24 + TITLE_OVERLAP, w: 60, h: 24 });
});

test('folded nodes hide children, summaries and boundaries', () => {
  const a = node('a', 'R', [node('a1', 'R'), node('a2', 'R')]);
  a.summaries = [{ node: node('s', 'R'), covers: ['a1', 'a2'] }];
  a.boundaries = [{ id: 'b', covers: ['a1'] }];
  a.folded = true;
  const layout = computeLayout(node('r', null, [a, node('b', 'R')]), size, zero, { x: 0, y: 0 });
  for (const id of ['a1', 'a2', 's']) assert.equal(layout.boxes.has(id), false);
  assert.equal(layout.braces.size, 0);
  assert.equal(layout.boundaries.size, 0);
  assert.equal(layout.boxes.has('a'), true);
  assert.equal(layout.boxes.has('b'), true);
});

test('manual offsets move a node and its whole subtree', () => {
  const tree = node('r', null, [node('a', 'R', [node('a1', 'R')])]);
  const plain = computeLayout(tree, size, zero, { x: 0, y: 0 }).boxes;
  const moved = computeLayout(tree, size, id => id === 'a' ? { x: 10, y: 30 } : { x: 0, y: 0 }, { x: 0, y: 0 }).boxes;
  assert.equal(moved.get('a').x - plain.get('a').x, 10);
  assert.equal(moved.get('a').y - plain.get('a').y, 30);
  assert.equal(moved.get('a1').x - plain.get('a1').x, 10);
  assert.equal(moved.get('a1').y - plain.get('a1').y, 30);
});

test('callouts sit above topics and tails point to the topic top edge', () => {
  const a = node('a', 'R');
  a.callout = 'c';
  const root = node('r', null, [a, node('b', 'R')]);
  const sizes = id => id === 'c' ? { w: 60, h: 20 } : { w: 100, h: 40 };
  const layout = computeLayout(root, sizes, zero, { x: 0, y: 0 });
  const box = layout.boxes.get('a');
  const bubble = layout.callouts.get('a');
  assert.equal(bubble.y + bubble.h + CALLOUT_GAP, box.y);
  assert.equal(bubble.x + bubble.w / 2, box.x + box.w / 2);
  assert.equal(layout.boxes.get('b').y - (box.y + box.h), 24);
  const tail = tailPoints({ x: 20, y: -60, w: 60, h: 30 }, { x: 0, y: 0, w: 100, h: 40 });
  assert.equal(tail.y, -60 + 30 - 6);
  assert.deepEqual(tail.points[0], tail.points[3]);
  assert.deepEqual({ x: tail.x + tail.points[2][0], y: tail.y + tail.points[2][1] }, { x: 50, y: -2 });
});

test('a wider callout pushes subtopics beyond both the topic and the bubble', () => {
  const a = node('a', 'R', [node('a1', 'R')]);
  a.callout = 'c';
  const sizes = id => id === 'c' ? { w: 300, h: 20 } : { w: 100, h: 40 };
  const layout = computeLayout(node('r', null, [a]), sizes, zero, { x: 0, y: 0 });
  const bubble = layout.callouts.get('a');
  assert.equal(bubble.x, layout.boxes.get('a').x);
  assert.equal(layout.boxes.get('a1').x, bubble.x + bubble.w + H_GAP);
  assert.deepEqual(calloutBox({ x: 0, y: 0, w: 100, h: 40 }, { w: 60, h: 20 }, 'R'), { x: 20, y: -36, w: 60, h: 20 });
  assert.equal(calloutBox({ x: 0, y: 0, w: 100, h: 40 }, { w: 200, h: 20 }, 'L').x, -100);
});

test('brace geometry mirrors on the left side', () => {
  const right = bracePoints({ x: 0, y: 0, w: 18, h: 80, side: 'R' });
  const left = bracePoints({ x: 0, y: 0, w: 18, h: 80, side: 'L' });
  assert.deepEqual(right[0], [0, 0]);
  assert.deepEqual(right[3], [18, 40]);
  assert.deepEqual(left[0], [18, 0]);
  assert.deepEqual(left[3], [0, 40]);
});

test('relationships leave boxes toward the bulged middle and read their bend back', () => {
  const a = { x: 0, y: 0, w: 100, h: 40 };
  const b = { x: 300, y: 0, w: 100, h: 40 };
  const straight = relationPoints(a, b, 0);
  assert.deepEqual(straight.start, { x: 100 + RELATION_GAP, y: 20 });
  assert.deepEqual(straight.end, { x: 300 - RELATION_GAP, y: 20 });
  const curved = relationPoints(a, b, 0.2);
  assert.ok(curved.mid.y > 20);
  const bent = relationPoints(a, { x: 200, y: 150, w: 80, h: 30 }, 0.3);
  const bend = relationBend([[0, 0], [bent.mid.x - bent.start.x, bent.mid.y - bent.start.y], [bent.end.x - bent.start.x, bent.end.y - bent.start.y]]);
  assert.ok(Math.abs(bend - 0.3) < 1e-9);
  assert.equal(relationBend([[0, 0], [1, 1]]), null);
  assert.ok(edgePath(a, b, 'R').startsWith('M 100 20 C '));
  const leftward = edgePath(b, a, 'L');
  assert.ok(leftward.startsWith('M 300 20 C '));
  assert.ok(leftward.endsWith(' 100 20'));
});

test('connector geometry uses the facing sides of freely placed boxes, including top and bottom', () => {
  const parent = { x: 0, y: 0, w: 100, h: 40 };
  const right = { x: 200, y: 20, w: 80, h: 30 };
  assert.deepEqual(edgeSides(parent, right, 'L'), { startSide: 'R', endSide: 'L' });
  assert.deepEqual(edgePoints(parent, right, 'L').start, { x: 100, y: 20 });
  assert.deepEqual(edgePoints(parent, right, 'L').end, { x: 200, y: 35 });
  assert.equal(edgePath(parent, right), 'M 100 20 C 150 20, 150 35, 200 35');

  const left = { x: -200, y: -10, w: 80, h: 30 };
  assert.deepEqual(edgeSides(parent, left, 'R'), { startSide: 'L', endSide: 'R' });
  assert.deepEqual(edgePoints(parent, left).start, { x: 0, y: 20 });
  assert.deepEqual(edgePoints(parent, left).end, { x: -120, y: 5 });

  const below = { x: 20, y: 150, w: 80, h: 30 };
  assert.deepEqual(edgeSides(parent, below, 'L'), { startSide: 'B', endSide: 'T' });
  assert.deepEqual(edgePoints(parent, below).start, { x: 50, y: 40 });
  assert.deepEqual(edgePoints(parent, below).end, { x: 60, y: 150 });
  assert.equal(edgePath(parent, below), 'M 50 40 C 50 95, 60 95, 60 150');

  const above = { x: 20, y: -150, w: 80, h: 30 };
  assert.deepEqual(edgeSides(parent, above, 'R'), { startSide: 'T', endSide: 'B' });
  assert.deepEqual(edgePoints(parent, above).start, { x: 50, y: 0 });
  assert.deepEqual(edgePoints(parent, above).end, { x: 60, y: -120 });

  // Normal mind-map branches stay on left/right even when siblings fan far vertically.
  const farBelow = { x: 200, y: 400, w: 80, h: 30 };
  assert.deepEqual(edgeSides(parent, farBelow, 'L'), { startSide: 'R', endSide: 'L' });
});

test('drop hit-testing and free-spot search behave as advertised', () => {
  const box = { x: 0, y: 0, w: 100, h: 40 };
  assert.equal(dropsOnto({ x: 50, y: 20 }, box), true);
  assert.equal(dropsOnto({ x: 50, y: 8 }, box), false);
  const view = { x: 0, y: 0, w: 1000, h: 800 };
  assert.deepEqual(findFreeSpot(view, [], { w: 200, h: 100 }, 20), { x: 500, y: 400 });
  const center = findFreeSpot(view, [{ x: 400, y: 350, w: 200, h: 100 }], { w: 200, h: 100 }, 20);
  assert.notDeepEqual(center, { x: 500, y: 400 });
  assert.deepEqual(findFreeSpot(view, [{ x: -100, y: -100, w: 1500, h: 1000 }], { w: 200, h: 100 }, 20), { x: 1520, y: 400 });
});

test('layout bounds, fitting and reveal keep content inside the viewport', () => {
  const layout = computeLayout(node('r', null, [node('a', 'R')]), size, zero, { x: 0, y: 0 });
  const bounds = boundsOfLayout(layout);
  assert.ok(bounds.w >= 100 + ROOT_H_GAP + 100);
  assert.ok(bounds.h >= 40);
  const fitted = fitViewport(bounds, 800, 600, 80);
  assert.ok(fitted.zoom > 0);
  assert.ok(fitted.x + (bounds.x + bounds.w / 2) * fitted.zoom === 400);
  const revealed = revealViewport({ x: 0, y: 0, zoom: 1 }, { x: 700, y: 640, w: 100, h: 50 }, 800, 600, 50);
  assert.ok(revealed.x < 0 && revealed.y < 0);
  assert.deepEqual(revealViewport({ x: 0, y: 0, zoom: 1 }, { x: 100, y: 100, w: 50, h: 50 }, 800, 600, 50), { x: 0, y: 0, zoom: 1 });
});
