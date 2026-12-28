import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { en, zh } from '../src/locales.js';

const srcDir = path.resolve('src');

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(jsx|js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('English and Chinese dictionaries have identical non-empty keys', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  for (const [key, value] of Object.entries(en)) {
    assert.equal(typeof value, 'string', key);
    assert.ok(value.trim().length > 0, key);
  }
  for (const [key, value] of Object.entries(zh)) {
    assert.equal(typeof value, 'string', key);
    assert.ok(value.trim().length > 0, key);
  }
});

test('every literal localization key used in the client source exists in both locales', () => {
  const used = new Set();
  for (const file of walk(srcDir)) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\bt\('([^']+)'/g)) {
      if (!match[1].includes('${')) used.add(match[1]);
    }
    for (const match of source.matchAll(/'(shortcut\.[^']+)'/g)) used.add(match[1]);
    for (const match of source.matchAll(/'(dialog\.shortcuts\.[^']+)'/g)) used.add(match[1]);
    for (const match of source.matchAll(/'(notice\.[^']+)'/g)) used.add(match[1]);
  }
  const missingEn = [...used].filter(key => !(key in en)).sort();
  const missingZh = [...used].filter(key => !(key in zh)).sort();
  assert.deepEqual(missingEn, []);
  assert.deepEqual(missingZh, []);
});

test('dynamic template, structure, theme, inspector and save keys are all present', () => {
  const dynamic = [];
  for (const id of ['blank', 'project', 'weekly', 'decision', 'welcome']) {
    dynamic.push(`template.${id}.title`, `template.${id}.desc`);
  }
  for (const id of ['balanced', 'free', 'right', 'left']) {
    dynamic.push(`inspector.structure.${id}`, `inspector.structure.${id}.desc`);
  }
  for (const id of ['classic', 'pastel', 'ocean', 'sunset', 'forest', 'monochrome']) {
    dynamic.push(`inspector.theme.${id}`);
  }
  dynamic.push(
    'inspector.topic', 'inspector.summary', 'inspector.boundary', 'inspector.relation', 'inspector.central',
    'topbar.save.saved', 'topbar.save.saving', 'topbar.save.error', 'topbar.save.unavailable',
  );
  for (const key of dynamic) {
    assert.ok(key in en, `missing en ${key}`);
    assert.ok(key in zh, `missing zh ${key}`);
  }
});

test('interpolation placeholders in the two dictionaries agree for every key', () => {
  const placeholders = value => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
  for (const key of Object.keys(en)) {
    assert.deepEqual(placeholders(en[key]), placeholders(zh[key]), key);
  }
});
