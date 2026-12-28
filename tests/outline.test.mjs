import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOutline, parseOutline, toMarkdown } from '../src/outline.js';

test('headings and nested lists become a tree', () => {
  const tree = parseOutline('# Plan\n- Goals\n  - Ship\n  - Measure\n- Team\n  1. Design\n  2. Build\n# Next');
  assert.deepEqual(tree.map(item => item.text), ['Plan', 'Next']);
  assert.deepEqual(tree[0].children.map(item => item.text), ['Goals', 'Team']);
  assert.deepEqual(tree[0].children[0].children.map(item => item.text), ['Ship', 'Measure']);
  assert.deepEqual(tree[0].children[1].children.map(item => item.text), ['Design', 'Build']);
  assert.equal(tree[0].children[0].children[0].text, 'Ship');
});

test('blockquotes become notes under items and headings', () => {
  const tree = parseOutline('# Heading\n> heading note\n- Item\n  > first line\n  > second line\n  - Child');
  assert.equal(tree[0].note, 'heading note');
  assert.equal(tree[0].children[0].note, 'first line\nsecond line');
  assert.equal(tree[0].children[0].children[0].text, 'Child');
});

test('continuation lines and plain lines are preserved', () => {
  const tree = parseOutline('- First line\n  second line\n\nplain topic\nanother topic');
  assert.equal(tree[0].text, 'First line\nsecond line');
  assert.equal(tree[1].text, 'plain topic');
  assert.equal(tree[2].text, 'another topic');
});

test('toMarkdown emits tab-indented bullets, continuation lines and quoted notes', () => {
  const md = toMarkdown([
    { text: 'Root', note: 'note\nsecond', children: [
      { text: 'Child\ncontinued', children: [{ text: 'Leaf', children: [] }] },
      { text: 'Other', children: [] },
    ] },
  ]);
  assert.equal(md, '- Root\n  > note\n  > second\n\t- Child\n\t  continued\n\t\t- Leaf\n\t- Other');
  const parsed = parseOutline(md);
  assert.equal(parsed[0].children[0].text, 'Child\ncontinued');
  assert.equal(parsed[0].note, 'note\nsecond');
});

test('rules vanish and blank or JSON text is not an outline', () => {
  const tree = parseOutline('---\nA\n***\nB');
  assert.deepEqual(tree.map(item => item.text), ['A', 'B']);
  assert.equal(isOutline('   '), false);
  assert.equal(isOutline('{"a":1}'), false);
  assert.equal(isOutline('[1,2]'), false);
  assert.equal(isOutline('{"not":"json"'), true);
  assert.equal(isOutline('# heading'), true);
});
