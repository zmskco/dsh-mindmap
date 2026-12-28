/** Small, safe Markdown renderer for topic notes: no HTML injection, no remote content. */

import React from 'react';
import { cx } from './ui.jsx';

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|\[[^\]\n]+\]\([^)\s]+\))/g;

function safeHref(raw) {
  try {
    const url = new URL(raw);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function renderInline(text, prefix = 'i') {
  const source = String(text ?? '');
  const pieces = source.split(INLINE).filter(part => part !== '');
  return pieces.map((part, index) => {
    const key = `${prefix}-${index}`;
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={key} className="mm-md-code">{part.slice(1, -1)}</code>;
    }
    if ((part.startsWith('**') && part.endsWith('**')) || (part.startsWith('__') && part.endsWith('__'))) {
      return <strong key={key}>{renderInline(part.slice(2, -2), key)}</strong>;
    }
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
      return <em key={key}>{renderInline(part.slice(1, -1), key)}</em>;
    }
    const link = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const href = safeHref(link[2]);
      if (!href) return <span key={key}>{link[1]}</span>;
      return <a key={key} href={href} target="_blank" rel="noreferrer noopener">{renderInline(link[1], key)}</a>;
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

const FENCE = /^\s*```/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s*>\s?(.*)$/;
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const startsBlock = line => FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || LIST.test(line);

function blocksOf(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (FENCE.test(line)) {
      const body = [];
      i += 1;
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++]);
      if (i < lines.length) i += 1;
      out.push(<pre key={`b${key++}`} className="mm-md-pre"><code>{body.join('\n')}</code></pre>);
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const level = Math.min(6, heading[1].length);
      const Tag = `h${level}`;
      out.push(<Tag key={`b${key++}`} className={`mm-md-h mm-md-h${level}`}>{renderInline(heading[2])}</Tag>);
      i += 1;
      continue;
    }
    if (RULE.test(line)) {
      out.push(<hr key={`b${key++}`} className="mm-md-hr" />);
      i += 1;
      continue;
    }
    if (QUOTE.test(line)) {
      const quoted = [];
      while (i < lines.length) {
        const match = QUOTE.exec(lines[i]);
        if (!match) break;
        quoted.push(match[1]);
        i += 1;
      }
      out.push(<blockquote key={`b${key++}`} className="mm-md-quote">{renderInline(quoted.join('\n'))}</blockquote>);
      continue;
    }
    if (LIST.test(line)) {
      const items = [];
      while (i < lines.length) {
        const match = LIST.exec(lines[i]);
        if (!match) break;
        const depth = Math.floor(match[1].replace(/\t/g, '  ').length / 2);
        const ordered = /\d/.test(match[2]);
        const number = ordered ? match[2].replace(/[.)]$/, '') : '';
        items.push(
          <div key={`l${key++}`} className="mm-md-li" style={{ marginLeft: Math.min(depth, 6) * 16 }}>
            <span className="mm-md-bullet" aria-hidden="true">{ordered ? `${number}.` : '•'}</span>
            <span>{renderInline(match[3], `l${key}`)}</span>
          </div>,
        );
        i += 1;
      }
      out.push(<div key={`b${key++}`} className="mm-md-list">{items}</div>);
      continue;
    }
    const paragraph = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) paragraph.push(lines[i++]);
    out.push(<p key={`b${key++}`} className="mm-md-p">{renderInline(paragraph.join('\n'))}</p>);
  }
  return out;
}

export function Markdown({ text, className }) {
  return <div className={cx('mm-md', className)}>{blocksOf(text)}</div>;
}
