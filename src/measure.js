/** Deterministic text measurement and layout assembly for native mind maps. */

import { computeLayout, boundsOfLayout } from './layout.js';
import { isSummary, toLayoutTree } from './model.js';

/**
 * Shared style tokens. The DOM applies these as border-box dimensions, and
 * the same numbers feed the pure layout, so connectors and boxes agree.
 */
export const TEXT_STYLES = {
  root: { fontSize: 19, lineHeight: 26, padX: 20, padY: 12, minWidth: 124, maxTextWidth: 300, fontWeight: 700, borderWidth: 2, radius: 16 },
  main: { fontSize: 15, lineHeight: 22, padX: 16, padY: 9, minWidth: 88, maxTextWidth: 260, fontWeight: 600, borderWidth: 2, radius: 12 },
  leaf: { fontSize: 13.5, lineHeight: 20, padX: 14, padY: 8, minWidth: 68, maxTextWidth: 250, fontWeight: 500, borderWidth: 1.5, radius: 10 },
  summary: { fontSize: 13.5, lineHeight: 19, padX: 14, padY: 8, minWidth: 84, maxTextWidth: 230, fontWeight: 600, borderWidth: 1.5, radius: 10 },
  callout: { fontSize: 12.5, lineHeight: 18, padX: 12, padY: 8, minWidth: 56, maxTextWidth: 220, fontWeight: 500, borderWidth: 1, radius: 12 },
  boundaryTitle: { fontSize: 12.5, lineHeight: 18, padX: 12, padY: 5, minWidth: 60, maxTextWidth: 200, fontWeight: 600, borderWidth: 1, radius: 7 },
  relationLabel: { fontSize: 12, lineHeight: 17, padX: 10, padY: 5, minWidth: 28, maxTextWidth: 170, fontWeight: 500, borderWidth: 1, radius: 8 },
};

const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

/** Approximate advance of one character at the given font size. */
export function charWidth(ch, fontSize, fontWeight = 500) {
  let factor = 0.55;
  if (/\s/.test(ch)) factor = 0.3;
  else if (CJK.test(ch)) factor = 1;
  else if (ch >= 'A' && ch <= 'Z') factor = 0.66;
  else if (ch >= 'a' && ch <= 'z') factor = 0.52;
  else if (ch >= '0' && ch <= '9') factor = 0.56;
  else if ('ilI.,:;\'!|'.includes(ch)) factor = 0.26;
  else if ('mwMW@'.includes(ch)) factor = 0.82;
  else if ('-_/\\()[]{}'.includes(ch)) factor = 0.38;
  const bold = fontWeight >= 600 ? 1.045 : 1;
  return fontSize * factor * bold;
}

export function measureTextWidth(text, fontSize, fontWeight = 500) {
  let width = 0;
  for (const ch of String(text ?? '')) width += charWidth(ch, fontSize, fontWeight);
  return width;
}

function tokensOf(paragraph) {
  const tokens = [];
  const re = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|[^\s\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]+|\s+/g;
  let match;
  while ((match = re.exec(paragraph))) tokens.push(match[0]);
  return tokens;
}

/**
 * Greedy word/CJK wrapping. The measurement is intentionally deterministic
 * and independent from the DOM, which keeps resize, zoom and export stable.
 */
export function wrapText(text, maxWidth, fontSize, fontWeight = 500) {
  const value = String(text ?? '');
  if (!value.length) return { lines: [''], width: 0 };
  const lines = [];
  for (const paragraph of value.split('\n')) {
    let current = '';
    let currentWidth = 0;
    let started = false;
    let produced = false;
    const pushLine = () => {
      lines.push(current.replace(/\s+$/, ''));
      current = '';
      currentWidth = 0;
      started = false;
      produced = true;
    };
    const appendChars = token => {
      for (const ch of token) {
        const w = charWidth(ch, fontSize, fontWeight);
        if (started && currentWidth + w > maxWidth) pushLine();
        current += ch;
        currentWidth += w;
        started = true;
      }
    };
    for (const token of tokensOf(paragraph)) {
      if (/^\s+$/.test(token)) {
        if (!started) continue;
        const w = charWidth(' ', fontSize, fontWeight);
        if (currentWidth + w <= maxWidth) {
          current += ' ';
          currentWidth += w;
        } else {
          pushLine();
        }
        continue;
      }
      const w = measureTextWidth(token, fontSize, fontWeight);
      if (w > maxWidth) {
        appendChars(token);
      } else {
        if (started && currentWidth + w > maxWidth) pushLine();
        current += token;
        currentWidth += w;
        started = true;
      }
    }
    if (started) pushLine();
    if (!produced) lines.push('');
  }
  return { lines, width: Math.max(0, ...lines.map(line => measureTextWidth(line, fontSize, fontWeight))) };
}

function measureBlock(text, style) {
  const wrap = wrapText(text && String(text).trim().length ? text : ' ', style.maxTextWidth, style.fontSize, style.fontWeight);
  const border = (style.borderWidth ?? 0) * 2;
  return {
    w: Math.max(style.minWidth, Math.ceil(wrap.width) + style.padX * 2 + border),
    h: wrap.lines.length * style.lineHeight + style.padY * 2 + border,
    lines: wrap.lines,
    style,
  };
}

export function nodeKind(map, node) {
  if (!node) return 'leaf';
  if (node.id === map.rootId) return 'root';
  if (isSummary(node)) return 'summary';
  if (node.parentId === map.rootId) return 'main';
  return 'leaf';
}

export function styleForNode(map, node) {
  return TEXT_STYLES[nodeKind(map, node)];
}

export function measureBoundaryTitle(title) {
  return measureBlock(title, TEXT_STYLES.boundaryTitle);
}

export function measureRelationLabel(label) {
  return measureBlock(label && label.trim() ? label : ' ', TEXT_STYLES.relationLabel);
}

export function measureCallout(text) {
  return measureBlock(text, TEXT_STYLES.callout);
}

/** Measure a topic as if its draft text were committed, for the live inline editor. */
export function measureTopicDraft(map, node, draft) {
  return measureBlock(draft, styleForNode(map, node));
}

/** Measure the whole map and compute its world layout. */
export function measureMap(map) {
  const { tree, sides } = toLayoutTree(map);
  const sizes = new Map();
  const size = id => {
    if (sizes.has(id)) return sizes.get(id);
    let measured;
    if (id.startsWith('callout:')) {
      const nodeId = id.slice('callout:'.length);
      measured = measureCallout(map.nodes[nodeId]?.callout ?? ' ');
    } else if (map.nodes[id]) {
      const node = map.nodes[id];
      measured = measureBlock(node.text, styleForNode(map, node));
    } else if (map.boundaries[id]) {
      measured = measureBoundaryTitle(map.boundaries[id].title);
    } else {
      measured = { w: 80, h: 30 };
    }
    sizes.set(id, measured);
    return measured;
  };
  const layout = computeLayout(
    tree,
    size,
    id => map.nodes[id]?.offset ?? { x: 0, y: 0 },
    { x: 0, y: 0 },
  );
  return { layout, tree, sides, sizes, sizeOf: size, bounds: boundsOfLayout(layout) };
}

/** Sizes measured at 100% zoom for hit-testing and drag previews. */
export function nodeBoxOf(measured, nodeId) {
  return measured.layout.boxes.get(nodeId) ?? null;
}
