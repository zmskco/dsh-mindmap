/**
 * Markdown outlines to topic trees and back.
 *
 * Adapted from Excalidraw Mind Map by Roman Provazník (MIT):
 * https://github.com/Dzoukr/ExcalidrawMindmapObsidianPlugin/blob/main/src/outline.ts
 */

const HEADING = /^(#{1,6})\s+(.*?)(?:\s+#+)?$/;
const BULLET = /^(?:[-*+]|\d+[.)])\s+(.*)$/;
const RULE = /^([-*_])(?:\s*\1){2,}$/;
const QUOTE = /^>\s?(.*)$/;
const LIST_LEVEL = 10;

function indentOf(line) {
  let w = 0;
  for (const ch of line) {
    if (ch === ' ') w++;
    else if (ch === '\t') w += 4;
    else break;
  }
  return w;
}

/**
 * Parse headings, bullet and numbered lists nested by indentation, and plain
 * lines into a tree. A blockquote indented under a list item, or directly
 * under a heading, is that item's note.
 */
export function parseOutline(md) {
  const top = [];
  const open = [];
  let indents = [];
  let last = null;
  let heading = null;
  const notes = new Map();

  const add = (level, text) => {
    const item = { text, children: [] };
    while (open.length && open[open.length - 1].level >= level) open.pop();
    (open.length ? open[open.length - 1].item.children : top).push(item);
    open.push({ level, item });
    return item;
  };

  for (const raw of md.replace(/\r\n?/g, '\n').split('\n')) {
    const content = raw.trim();
    if (!content || RULE.test(content)) continue;
    const indent = indentOf(raw);
    const q = QUOTE.exec(content);
    const noted = q && (last && indent > last.indent ? last.item : heading);
    if (q && noted) {
      notes.set(noted, [...(notes.get(noted) ?? []), q[1]]);
      continue;
    }
    heading = null;
    const h = indent < 4 ? HEADING.exec(content) : null;
    if (h) {
      heading = add(h[1].length, h[2]);
      indents = [];
      last = null;
      continue;
    }
    const b = BULLET.exec(content);
    if (b) {
      while (indents.length && indents[indents.length - 1] > indent) indents.pop();
      if (!indents.length || indents[indents.length - 1] < indent) indents.push(indent);
      last = { item: add(LIST_LEVEL + indents.length - 1, b[1].trim()), indent };
      continue;
    }
    if (last && indent > last.indent) {
      last.item.text += '\n' + content;
      continue;
    }
    add(LIST_LEVEL, content);
    indents = [];
    last = null;
  }
  for (const [item, lines] of notes) {
    const note = lines.join('\n').replace(/^\s*\n|\n\s*$/g, '');
    if (note.trim()) item.note = note;
  }
  return top;
}

/** Bullet list indented with tabs; notes become blockquotes under their item. */
export function toMarkdown(items) {
  const out = [];
  const walk = (it, depth) => {
    const pad = '\t'.repeat(depth);
    const [first, ...rest] = it.text.split('\n');
    out.push(`${pad}- ${first}`);
    for (const line of rest) if (line.trim()) out.push(`${pad}  ${line}`);
    if (it.note?.trim()) {
      for (const line of it.note.split('\n')) out.push(line.trim() ? `${pad}  > ${line}` : `${pad}  >`);
    }
    for (const c of it.children) walk(c, depth + 1);
  };
  for (const it of items) walk(it, 0);
  return out.join('\n');
}

/** All texts in the outline and its nested children. */
export function outlineTexts(items) {
  return items.flatMap(it => [it.text, ...outlineTexts(it.children)]);
}

/** Whether pasted text should become topics: anything but blank text or JSON. */
export function isOutline(text) {
  const t = text.trim();
  if (!t) return false;
  if (t.startsWith('{') || t.startsWith('[')) {
    try {
      JSON.parse(t);
      return false;
    } catch {
      // not JSON after all
    }
  }
  return true;
}
