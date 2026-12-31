/** Original inline glyphs for the mindmap workspace. They inherit color and never load network assets. */

import React from 'react';

const GLYPHS = {
  plus: () => <path d="M12 5v14M5 12h14" />,
  minus: () => <path d="M5 12h14" />,
  close: () => <path d="M6 6l12 12M18 6 6 18" />,
  check: () => <path d="m5 12.5 4.2 4.2L19 6.8" />,
  chevronDown: () => <path d="m6 9 6 6 6-6" />,
  chevronRight: () => <path d="m9 6 6 6-6 6" />,
  chevronLeft: () => <path d="m15 6-6 6 6 6" />,
  search: () => <><circle cx="10.8" cy="10.8" r="6.3" /><path d="m15.6 15.6 4.4 4.4" /></>,
  undo: () => <><path d="M9 7 4.5 11.5 9 16" /><path d="M5 11.5h8.5a5 5 0 0 1 0 10H11" /></>,
  redo: () => <><path d="m15 7 4.5 4.5L15 16" /><path d="M19 11.5h-8.5a5 5 0 0 0 0 10H13" /></>,
  panelLeft: () => <><rect x="3" y="4.5" width="18" height="15" rx="2.5" /><path d="M9 4.8v14.4" /></>,
  panelRight: () => <><rect x="3" y="4.5" width="18" height="15" rx="2.5" /><path d="M15 4.8v14.4" /></>,
  export: () => <><path d="M12 15V4" /><path d="m8 8 4-4 4 4" /><path d="M5 14v5h14v-5" /></>,
  download: () => <><path d="M12 4v11" /><path d="m8 11 4 4 4-4" /><path d="M5 19.5h14" /></>,
  upload: () => <><path d="M12 19V8" /><path d="m8 12 4-4 4 4" /><path d="M5 4.5h14" /></>,
  help: () => <><circle cx="12" cy="12" r="8.5" /><path d="M9.7 9.3a2.4 2.4 0 1 1 3.3 2.2c-.9.4-1 1.1-1 1.8" /><circle cx="12" cy="16.6" r=".8" fill="currentColor" stroke="none" /></>,
  child: () => <><circle cx="5" cy="12" r="2.2" /><circle cx="18.5" cy="6" r="2.2" /><circle cx="18.5" cy="18" r="2.2" /><path d="M7 11.2h4.2c2.3 0 2.3-4.8 4.8-4.8h.3M7 12.8h4.2c2.3 0 2.3 4.8 4.8 4.8h.3" /></>,
  sibling: () => <><circle cx="6" cy="7.5" r="2.2" /><circle cx="6" cy="16.5" r="2.2" /><circle cx="18.5" cy="12" r="2.4" /><path d="M8.2 7.5h2.2c1.7 0 1.7 4.5 3.7 4.5M8.2 16.5h2.2c1.7 0 1.7-4.5 3.7-4.5" /><path d="M18.5 6.3v3.3M16.9 8h3.2" /></>,
  note: () => <><path d="M6 3.8h8.6L19 8.2v12H6z" /><path d="M14.3 4v4.5H19" /><path d="M9 12h6M9 15.3h4.4" /></>,
  callout: () => <><path d="M4.5 5.2h15v10.2H12l-4.3 3.4v-3.4H4.5z" /><path d="M8 9h8M8 12h5" /></>,
  summary: () => <><path d="M7 4.5c-2.4 0-2.8 1.8-2.8 3.7 0 2.1-.7 3.3-1.7 3.8 1 .5 1.7 1.7 1.7 3.8 0 1.9.4 3.7 2.8 3.7" /><path d="M13 4.5c2.4 0 2.8 1.8 2.8 3.7 0 2.1.7 3.3 1.7 3.8-1 .5-1.7 1.7-1.7 3.8 0 1.9-.4 3.7-2.8 3.7" /><path d="M18.2 12h1.8" /></>,
  boundary: () => <><rect x="3.5" y="6.5" width="17" height="13" rx="2.6" strokeDasharray="2.8 2.8" /><path d="M7.5 3.8h6.5v3H7.5z" /><path d="M8.2 12.4h7.6M8.2 15.5h4.8" /></>,
  relation: () => <><path d="M4.5 17.5C7 5.5 17 18.5 19.5 6.5" /><path d="m16.6 8.3 2.9-1.8.3 3.4" /></>,
  highlight: () => <><path d="m14.7 4.6 4.7 4.7-7.6 7.6-4.7-4.7z" /><path d="m7.1 12.2-2.6 5.2 5.2-2.6" /><path d="M13.7 19.5H20" /></>,
  trash: () => <><path d="M4.8 7h14.4M9.5 7V4.5h5V7M7 7l.9 12.3h8.2L17 7" /><path d="M10.2 10.5v5.5M13.8 10.5v5.5" /></>,
  edit: () => <><path d="m5 16.8-.8 3 3-.8L18.4 7.8l-2.2-2.2z" /><path d="m14.7 7.2 2.2 2.2" /></>,
  duplicate: () => <><rect x="8" y="8" width="11.5" height="11.5" rx="2" /><path d="M16 8V6.5A2 2 0 0 0 14 4.5H6.5a2 2 0 0 0-2 2V14a2 2 0 0 0 2 2H8" /></>,
  copy: () => <><rect x="8" y="8" width="11.5" height="11.5" rx="2" /><path d="M16 8V6.5A2 2 0 0 0 14 4.5H6.5a2 2 0 0 0-2 2V14a2 2 0 0 0 2 2H8" /></>,
  fold: () => <><circle cx="6" cy="12" r="2.2" /><path d="M8.2 12h4.3" /><circle cx="17.5" cy="12" r="4" fill="currentColor" stroke="none" /><path d="M15.9 12h3.2" stroke="var(--mm-contrast, #fff)" /></>,
  unfold: () => <><circle cx="6" cy="12" r="2.2" /><path d="M8.2 12h4.3" /><circle cx="17.5" cy="12" r="4" fill="currentColor" stroke="none" /><path d="M15.9 12h3.2M17.5 10.4v3.2" stroke="var(--mm-contrast, #fff)" /></>,
  fit: () => <><path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15" /><rect x="8.2" y="8.2" width="7.6" height="7.6" rx="1.4" /></>,
  template: () => <><rect x="3.8" y="3.8" width="7" height="7" rx="1.8" /><rect x="13.2" y="3.8" width="7" height="7" rx="1.8" /><rect x="3.8" y="13.2" width="7" height="7" rx="1.8" /><path d="M16.7 13.2v7M13.2 16.7h7" /></>,
  palette: () => <><path d="M12 3.8a8.2 8.2 0 1 0 0 16.4c1.2 0 2-.8 2-1.8 0-.7-.4-1.2-.4-1.8 0-.8.7-1.5 1.7-1.5h1.9a3.2 3.2 0 0 0 3.2-3.2c0-4.4-3.8-8.1-8.4-8.1Z" /><circle cx="7.9" cy="10.2" r=".9" fill="currentColor" stroke="none" /><circle cx="10.3" cy="7.2" r=".9" fill="currentColor" stroke="none" /><circle cx="14" cy="7.1" r=".9" fill="currentColor" stroke="none" /><circle cx="16.5" cy="10" r=".9" fill="currentColor" stroke="none" /></>,
  keyboard: () => <><rect x="2.8" y="6" width="18.4" height="12" rx="2.4" /><path d="M6 9.6h.01M9.2 9.6h.01M12.4 9.6h.01M15.6 9.6h.01M18 9.6h.01M6 12.6h.01M9.2 12.6h.01M12.4 12.6h.01M15.6 12.6h.01M18 12.6h.01M7.5 15.3h9" /></>,
  warning: () => <><path d="M12 4.2 21 19.5H3z" /><path d="M12 9v5" /><circle cx="12" cy="16.6" r=".8" fill="currentColor" stroke="none" /></>,
  info: () => <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.2" /><circle cx="12" cy="7.8" r=".8" fill="currentColor" stroke="none" /></>,
  more: () => <><circle cx="5.5" cy="12" r="1.2" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" /><circle cx="18.5" cy="12" r="1.2" fill="currentColor" stroke="none" /></>,
  link: () => <><path d="M9.8 14.2 14.2 9.8" /><path d="M7.7 16.3a3.8 3.8 0 0 1 0-5.4l2-2a3.8 3.8 0 0 1 5.4 0" /><path d="M16.3 7.7a3.8 3.8 0 0 1 0 5.4l-2 2a3.8 3.8 0 0 1-5.4 0" /></>,
  folder: () => <><path d="M3.5 7.2A2 2 0 0 1 5.5 5.2h4l1.8 2h7.2a2 2 0 0 1 2 2v7.6a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2z" /></>,
  history: () => <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l4 2" /></>,
  file: () => <><path d="M6 3.8h8.6L19 8.2v12H6z" /><path d="M14.3 4v4.5H19" /><path d="M9 12h6M9 15.3h6" /></>,
  dot: () => <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />,
};

const STRUCTURE_GLYPHS = {
  balanced: () => <><circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" /><circle cx="4.5" cy="7.5" r="2" /><circle cx="4.5" cy="16.5" r="2" /><circle cx="19.5" cy="7.5" r="2" /><circle cx="19.5" cy="16.5" r="2" /><path d="M9.7 10.8 6.5 8.9M9.7 13.2l-3.2 1.9M14.3 10.8l3.2-1.9M14.3 13.2l3.2 1.9" /></>,
  free: () => <><circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" /><circle cx="4.5" cy="6.5" r="2" /><circle cx="19.5" cy="9.5" r="2" /><circle cx="6" cy="18" r="2" /><path d="M9.7 10.8 6.5 7.8M14.3 10.8l3.2-1M9.9 13.8l-2 2.7" /></>,
  right: () => <><circle cx="5" cy="12" r="2.4" fill="currentColor" stroke="none" /><circle cx="18.5" cy="7" r="2" /><circle cx="18.5" cy="17" r="2" /><path d="M7.6 11.1 16.5 7.9M7.6 12.9l8.9 3.2" /></>,
  left: () => <><circle cx="19" cy="12" r="2.4" fill="currentColor" stroke="none" /><circle cx="5.5" cy="7" r="2" /><circle cx="5.5" cy="17" r="2" /><path d="m16.4 11.1-8.9-3.2M16.4 12.9l-8.9 3.2" /></>,
};

export function Icon({ name, size = 18, strokeWidth = 1.7, className }) {
  const glyph = GLYPHS[name] ?? GLYPHS.dot;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {glyph()}
    </svg>
  );
}

export function StructureGlyph({ structure, size = 34 }) {
  const glyph = STRUCTURE_GLYPHS[structure] ?? STRUCTURE_GLYPHS.balanced;
  return (
    <svg width={size} height={size * 0.78} viewBox="0 0 24 20" fill="none" stroke="currentColor"
      strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {glyph()}
    </svg>
  );
}

/** Sidebar entry glyph, rendered directly at the size the host asks for. */
export function MindmapGlyph({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="5.1" cy="12" r="2.35" fill="currentColor" stroke="none" />
      <circle cx="18.3" cy="6" r="2.1" />
      <circle cx="18.3" cy="18" r="2.1" />
      <circle cx="11.3" cy="12" r="1.85" />
      <path d="M7.4 11.3 9.5 12M13.1 11.2c2-.5 1.4-4.4 3.1-4.4M13.1 12.8c2 .5 1.4 4.4 3.1 4.4M7.4 12.7l2.9-.5" />
    </svg>
  );
}
