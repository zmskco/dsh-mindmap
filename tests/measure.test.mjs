import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addChild, createBoundary, createMap, createRelation, createSummary, setCallout, setNote } from '../src/model.js';
import {
  TEXT_STYLES, measureBoundaryTitle, measureCallout, measureMap, measureRelationLabel, measureTextWidth,
  measureTopicDraft, nodeKind, wrapText,
} from '../src/measure.js';

test('Latin text wraps at word boundaries and CJK text wraps between characters', () => {
  const latin = wrapText('A short sentence that should wrap over several lines cleanly', 110, 14);
  assert.ok(latin.lines.length >= 2);
  assert.ok(latin.lines.every(line => measureTextWidth(line, 14) <= 110));
  assert.equal(latin.lines.join(' '), 'A short sentence that should wrap over several lines cleanly');
  const cjk = wrapText('这是一个需要自动换行的中文主题句子用于测试布局', 90, 14);
  assert.ok(cjk.lines.length >= 2);
  assert.ok(cjk.lines.every(line => measureTextWidth(line, 14) <= 90));
  assert.equal(cjk.lines.join(''), '这是一个需要自动换行的中文主题句子用于测试布局');
  assert.deepEqual(wrapText('', 100, 14), { lines: [''], width: 0 });
  assert.deepEqual(wrapText('line one\nline two', 200, 14).lines, ['line one', 'line two']);
});

test('measuring a topic draft grows width and height monotonically', () => {
  const map = createMap({ rootText: 'Root' });
  const a = addChild(map, map.rootId, 'Short');
  const short = measureTopicDraft(map, map.nodes[a], 'Short');
  const long = measureTopicDraft(map, map.nodes[a], 'A much longer topic label that wraps over multiple lines and takes more room');
  const taller = measureTopicDraft(map, map.nodes[a], 'One\nTwo\nThree');
  assert.ok(long.w >= short.w);
  assert.ok(long.h >= short.h);
  assert.ok(taller.h > short.h);
  assert.equal(long.style, TEXT_STYLES.main);
  assert.equal(nodeKind(map, map.nodes[a]), 'main');
  assert.equal(nodeKind(map, stripSampleRoot(map)), 'root');
});

function stripSampleRoot(map) {
  return map.nodes[map.rootId];
}

test('callout, boundary title and relation label measurements are deterministic', () => {
  const a = measureCallout('A longer callout bubble that wraps onto a second line');
  const b = measureCallout('A longer callout bubble that wraps onto a second line');
  assert.deepEqual(a, b);
  assert.ok(a.h > TEXT_STYLES.callout.lineHeight + TEXT_STYLES.callout.padY * 2);
  assert.equal(a.w <= TEXT_STYLES.callout.maxTextWidth + TEXT_STYLES.callout.padX * 2 + 2, true);
  assert.equal(measureBoundaryTitle('Frame').h, TEXT_STYLES.boundaryTitle.lineHeight + TEXT_STYLES.boundaryTitle.padY * 2 + 2);
  assert.ok(measureRelationLabel('label').w >= TEXT_STYLES.relationLabel.minWidth);
});

test('layout includes every visible node and decoration, even with long Chinese content', () => {
  const map = createMap({ title: 'Measure', rootText: '项目中心主题' });
  const a = addChild(map, map.rootId, '这是一个比较长的中文主题用于观察自动换行效果');
  const b = addChild(map, a, 'A child with a fairly long English label that should wrap');
  const c = addChild(map, a, 'C');
  setNote(map, a, 'Note that takes no canvas room.');
  setCallout(map, a, 'A callout that is wider than some nodes and must reserve space');
  createSummary(map, [b, c], 'Summary of the children');
  createBoundary(map, [b, c], 'A boundary with a title');
  createRelation(map, a, b, 'needs');
  const measured = measureMap(map);
  for (const id of [map.rootId, a, b, c]) assert.ok(measured.layout.boxes.has(id));
  const summary = Object.values(map.nodes).find(n => n.summaryOf);
  assert.ok(measured.layout.braces.has(summary.id));
  const boundary = Object.values(map.boundaries)[0];
  assert.ok(measured.layout.boundaries.has(boundary.id));
  assert.ok(measured.layout.callouts.has(a));
  const rootBox = measured.layout.boxes.get(map.rootId);
  assert.ok(rootBox.w > 100);
  assert.ok(measured.bounds.x < 0 && measured.bounds.w > 0);
});
