/**
 * Pure mind-map layout math.
 *
 * Adapted from Excalidraw Mind Map by Roman Provazník (MIT):
 * https://github.com/Dzoukr/ExcalidrawMindmapObsidianPlugin/blob/main/src/layout.ts
 * The Excalidraw-specific integration was removed; the geometry is unchanged.
 */

export const ROOT_H_GAP = 70;
export const H_GAP = 40;
export const V_GAP_L1 = 24;
export const V_GAP = 12;
export const BRACE_GAP = 10;
export const BRACE_W = 18;
export const SUMMARY_GAP = 12;
export const BOUNDARY_PAD = 10;
export const TITLE_INSET = 14;
export const TITLE_OVERLAP = 2;
export const CALLOUT_GAP = 16;
export const TAIL_HALF = 7;
export const TAIL_INSET = 6;
export const RELATION_GAP = 6;
export const RELATION_BEND = 0.2;

const vGap = depth => (depth <= 1 ? V_GAP_L1 : V_GAP);

/** Index range of the covered ids among kids, when they are all there. */
function rangeIn(kids, covers) {
  const idx = covers.map(id => kids.findIndex(k => k.id === id));
  if (!idx.length || idx.some(i => i < 0)) return null;
  return { from: Math.min(...idx), to: Math.max(...idx) };
}

/** Children grouped for stacking: a single child, or a run spanned by one or more summaries. */
function segments(kids, summaries) {
  const ranges = [];
  for (const s of summaries ?? []) {
    const r = rangeIn(kids, s.covers);
    if (r) ranges.push({ ...r, s });
  }
  ranges.sort((a, b) => a.from - b.from);
  const out = [];
  let i = 0;
  let r = 0;
  while (i < kids.length) {
    if (r < ranges.length && ranges[r].from === i) {
      let to = ranges[r].to;
      const ss = [];
      while (r < ranges.length && ranges[r].from <= to) {
        to = Math.max(to, ranges[r].to);
        ss.push(ranges[r++].s);
      }
      out.push({ kids: kids.slice(i, to + 1), summaries: ss });
      i = to + 1;
    } else {
      out.push({ kids: [kids[i++]], summaries: [] });
    }
  }
  return out;
}

/** The tree as shown: a folded node keeps none of its children, summaries and boundaries. */
function shown(n) {
  if (n.folded) return { id: n.id, side: n.side, children: [], callout: n.callout };
  return {
    id: n.id,
    side: n.side,
    callout: n.callout,
    children: n.children.map(shown),
    summaries: n.summaries?.map(s => ({ node: shown(s.node), covers: s.covers })),
    boundaries: n.boundaries,
  };
}

/**
 * Horizontal mind-map layout. Root is centered at rootCenter; main branches
 * go right or left; subtrees stack vertically and center on their parent.
 * Offsets shift a node and its subtree. Boundaries, braces, summaries and
 * callouts reserve their own room. Hidden nodes get no box.
 */
export function computeLayout(tree, size, offset, rootCenter) {
  const root = shown(tree);
  const subtreeHeight = new Map();
  const above = new Map();

  // Extra room above the first and below the last child a boundary encloses.
  const margins = (owner, kids) => {
    const top = new Map();
    const bottom = new Map();
    for (const b of owner.boundaries ?? []) {
      const r = rangeIn(kids, b.covers);
      if (!r) continue;
      const first = kids[r.from].id;
      const last = kids[r.to].id;
      top.set(first, (top.get(first) ?? 0) + BOUNDARY_PAD + size(b.id).h - TITLE_OVERLAP);
      bottom.set(last, (bottom.get(last) ?? 0) + BOUNDARY_PAD);
    }
    return { top: id => top.get(id) ?? 0, bottom: id => bottom.get(id) ?? 0 };
  };
  const kidsHeight = (kids, m, depth) =>
    kids.reduce((a, k) => a + m.top(k.id) + subtreeHeight.get(k.id) + m.bottom(k.id), 0)
    + vGap(depth) * (kids.length - 1);
  const segmentHeight = (g, m, depth) =>
    Math.max(kidsHeight(g.kids, m, depth), ...g.summaries.map(s => subtreeHeight.get(s.node.id)));
  const stackHeight = (segs, m, depth) =>
    segs.reduce((a, g) => a + segmentHeight(g, m, depth), 0) + vGap(depth) * (segs.length - 1);

  const measure = (n, depth) => {
    for (const c of n.children) measure(c, depth + 1);
    for (const s of n.summaries ?? []) measure(s.node, depth + 1);
    const own = size(n.id).h;
    const lift = n.callout ? size(n.callout).h + CALLOUT_GAP : 0;
    const kids = n.children;
    const stack = kids.length ? stackHeight(segments(kids, n.summaries), margins(n, kids), depth + 1) : 0;
    const up = Math.max(stack / 2, own / 2 + lift);
    const h = up + Math.max(stack / 2, own / 2);
    subtreeHeight.set(n.id, h);
    above.set(n.id, up);
    return h;
  };
  for (const c of root.children) measure(c, 1);
  for (const s of root.summaries ?? []) measure(s.node, 1);

  const boxes = new Map();
  const braces = new Map();
  const boundaries = new Map();
  const callouts = new Map();
  const decorations = new Map();
  const placeCallout = (n, box) => {
    if (n.callout) callouts.set(n.id, calloutBox(box, size(n.callout), n.side));
  };
  const reach = (n, box) => {
    const c = callouts.get(n.id);
    if (!c) return box;
    const x = Math.min(box.x, c.x);
    return { ...box, x, w: Math.max(box.x + box.w, c.x + c.w) - x };
  };
  const rs = size(root.id);
  const rootBox = { x: rootCenter.x - rs.w / 2, y: rootCenter.y - rs.h / 2, w: rs.w, h: rs.h };
  boxes.set(root.id, rootBox);
  placeCallout(root, rootBox);

  const subtreeBoxes = n => [
    boxes.get(n.id),
    ...(callouts.has(n.id) ? [callouts.get(n.id)] : []),
    ...n.children.flatMap(subtreeBoxes),
    ...(n.summaries ?? []).flatMap(s => decorations.get(s.node.id) ?? []),
    ...(n.boundaries ?? []).flatMap(b => decorations.get(b.id) ?? []),
  ];
  const bounds = bs => {
    const x = Math.min(...bs.map(b => b.x));
    const y = Math.min(...bs.map(b => b.y));
    return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y };
  };

  const placeSummary = (s, covered, side, depth) => {
    const c = bounds(covered);
    const brace = side === 'R'
      ? { x: c.x + c.w + BRACE_GAP, y: c.y, w: BRACE_W, h: c.h, side }
      : { x: c.x - BRACE_GAP - BRACE_W, y: c.y, w: BRACE_W, h: c.h, side };
    braces.set(s.node.id, brace);
    const sz = size(s.node.id);
    const o = offset(s.node.id);
    const x = side === 'R' ? brace.x + brace.w + SUMMARY_GAP : brace.x - SUMMARY_GAP - sz.w;
    const box = { x: x + o.x, y: c.y + c.h / 2 - sz.h / 2 + o.y, w: sz.w, h: sz.h };
    boxes.set(s.node.id, box);
    placeCallout(s.node, box);
    place(reach(s.node, box), s.node, s.node.children, side, depth + 1);
    decorations.set(s.node.id, [brace, ...subtreeBoxes(s.node)]);
  };

  const placeBoundary = (b, covered) => {
    const c = bounds(covered);
    const frame = { x: c.x - BOUNDARY_PAD, y: c.y - BOUNDARY_PAD, w: c.w + 2 * BOUNDARY_PAD, h: c.h + 2 * BOUNDARY_PAD };
    const t = size(b.id);
    const title = { x: frame.x + TITLE_INSET, y: frame.y - t.h + TITLE_OVERLAP, w: t.w, h: t.h };
    boundaries.set(b.id, { frame, title });
    decorations.set(b.id, [frame, title]);
  };

  const place = (parent, owner, kids, side, depth) => {
    if (!kids.length) return;
    const gap = vGap(depth);
    const m = margins(owner, kids);
    const segs = segments(kids, owner.summaries);
    let top = parent.y + parent.h / 2 - stackHeight(segs, m, depth) / 2;
    const hGap = depth === 1 ? ROOT_H_GAP : H_GAP;
    for (const g of segs) {
      const gh = segmentHeight(g, m, depth);
      let t = top + (gh - kidsHeight(g.kids, m, depth)) / 2;
      for (const k of g.kids) {
        t += m.top(k.id);
        const s = size(k.id);
        const sh = subtreeHeight.get(k.id);
        const o = offset(k.id);
        const x = side === 'R' ? parent.x + parent.w + hGap : parent.x - hGap - s.w;
        const box = { x: x + o.x, y: t + above.get(k.id) - s.h / 2 + o.y, w: s.w, h: s.h };
        boxes.set(k.id, box);
        placeCallout(k, box);
        place(reach(k, box), k, k.children, side, depth + 1);
        t += sh + m.bottom(k.id) + gap;
      }
      top += gh + gap;
    }

    // Summaries and boundaries of this level, narrowest first, so each takes in those within its range.
    const fits = covers => !!rangeIn(kids, covers);
    const decos = [
      ...(owner.boundaries ?? []).filter(b => fits(b.covers)).map(b => ({ id: b.id, covers: b.covers, boundary: b })),
      ...(owner.summaries ?? []).filter(s => fits(s.covers)).map(s => ({ id: s.node.id, covers: s.covers, summary: s })),
    ];
    decos.sort((a, b) => a.covers.length - b.covers.length || (a.boundary ? 0 : 1) - (b.boundary ? 0 : 1));
    const done = [];
    for (const d of decos) {
      const covered = [
        ...kids.filter(k => d.covers.includes(k.id)).flatMap(subtreeBoxes),
        ...done.filter(x => x.covers.every(id => d.covers.includes(id))).flatMap(x => decorations.get(x.id)),
      ];
      if (d.summary) placeSummary(d.summary, covered, side, depth);
      else placeBoundary(d.boundary, covered);
      done.push(d);
    }
  };
  place(reach(root, rootBox), root, root.children.filter(c => c.side !== 'L'), 'R', 1);
  place(reach(root, rootBox), root, root.children.filter(c => c.side === 'L'), 'L', 1);
  return { boxes, braces, boundaries, callouts, rootBox, root };
}

/** Callout bubble right above its topic, centered unless wider than the topic on the side. */
export function calloutBox(topic, s, side = null) {
  const centered = topic.x + topic.w / 2 - s.w / 2;
  const x = s.w <= topic.w || side === null ? centered : side === 'R' ? topic.x : topic.x + topic.w - s.w;
  return { x, y: topic.y - CALLOUT_GAP - s.h, w: s.w, h: s.h };
}

/** Tail of a callout: a closed triangle from behind the bubble's bottom edge to the topic's top edge. */
export function tailPoints(bubble, topic) {
  const half = Math.min(TAIL_HALF, bubble.w / 4);
  const tip = { x: topic.x + topic.w / 2, y: topic.y - 2 };
  const cx = Math.min(Math.max(tip.x, bubble.x + half), bubble.x + bubble.w - half);
  const x = cx - half;
  const y = bubble.y + bubble.h - TAIL_INSET;
  return { x, y, points: [[0, 0], [2 * half, 0], [tip.x - x, tip.y - y], [0, 0]] };
}

/** Points of the summary brace relative to its box, drawn as a smoothed line. */
export function bracePoints(b) {
  const r = Math.min(8, b.h / 4);
  const mid = b.w * 0.45;
  const pts = [[0, 0], [mid, r], [mid, b.h / 2 - r], [b.w, b.h / 2], [mid, b.h / 2 + r], [mid, b.h - r], [0, b.h]];
  return b.side === 'R' ? pts : pts.map(([x, y]) => [b.w - x, y]);
}

/**
 * Pick the two box edges that face each other. Left/right are used whenever
 * the boxes are horizontally separated, which keeps ordinary mind-map
 * branches on their usual sides. Top/bottom take over when their horizontal
 * ranges overlap and the boxes are vertically separated, so freely positioned
 * topics can connect through any of the four sides without crossing the box.
 */
export function edgeSides(parent, child, preferredSide = 'R') {
  if (child.x >= parent.x + parent.w) return { startSide: 'R', endSide: 'L' };
  if (child.x + child.w <= parent.x) return { startSide: 'L', endSide: 'R' };
  if (child.y >= parent.y + parent.h) return { startSide: 'B', endSide: 'T' };
  if (child.y + child.h <= parent.y) return { startSide: 'T', endSide: 'B' };
  // Overlapping boxes have no facing pair; use the center direction and then
  // the logical branch side as a stable fallback.
  const dx = child.x + child.w / 2 - (parent.x + parent.w / 2);
  const dy = child.y + child.h / 2 - (parent.y + parent.h / 2);
  if (Math.abs(dy) > Math.abs(dx)) return dy >= 0 ? { startSide: 'B', endSide: 'T' } : { startSide: 'T', endSide: 'B' };
  if (dx !== 0) return dx > 0 ? { startSide: 'R', endSide: 'L' } : { startSide: 'L', endSide: 'R' };
  return preferredSide === 'L' ? { startSide: 'L', endSide: 'R' } : { startSide: 'R', endSide: 'L' };
}

/** Connector end points on the facing sides of a parent and a child box. */
export function edgePoints(parent, child, preferredSide = 'R') {
  const { startSide, endSide } = edgeSides(parent, child, preferredSide);
  const pcx = parent.x + parent.w / 2;
  const pcy = parent.y + parent.h / 2;
  const ccx = child.x + child.w / 2;
  const ccy = child.y + child.h / 2;
  const pointOn = (box, cx, cy, side) => {
    if (side === 'L') return { x: box.x, y: cy };
    if (side === 'R') return { x: box.x + box.w, y: cy };
    if (side === 'T') return { x: cx, y: box.y };
    return { x: cx, y: box.y + box.h };
  };
  return {
    start: pointOn(parent, pcx, pcy, startSide),
    end: pointOn(child, ccx, ccy, endSide),
    startSide,
    endSide,
  };
}

/** Cubic connector path between the facing sides of two boxes. */
export function edgePath(parent, child, preferredSide = 'R') {
  const { start, end, startSide } = edgePoints(parent, child, preferredSide);
  if (startSide === 'T' || startSide === 'B') {
    const bend = Math.max(24, Math.abs(end.y - start.y) * 0.5);
    const dy = startSide === 'B' ? bend : -bend;
    return `M ${start.x} ${start.y} C ${start.x} ${start.y + dy}, ${end.x} ${end.y - dy}, ${end.x} ${end.y}`;
  }
  const bend = Math.max(24, Math.abs(end.x - start.x) * 0.5);
  const dx = startSide === 'R' ? bend : -bend;
  return `M ${start.x} ${start.y} C ${start.x + dx} ${start.y}, ${end.x - dx} ${end.y}, ${end.x} ${end.y}`;
}

function exitPoint(b, toward, gap) {
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  const hw = b.w / 2 + gap;
  const hh = b.h / 2 + gap;
  if (Math.abs(dx) <= hw && Math.abs(dy) <= hh) return c;
  const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

/** Curved relationship from box a to box b through three points. */
export function relationPoints(a, b, bend) {
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const len = Math.hypot(cb.x - ca.x, cb.y - ca.y) || 1;
  const n = { x: -(cb.y - ca.y) / len, y: (cb.x - ca.x) / len };
  const control = { x: (ca.x + cb.x) / 2 + n.x * bend * len, y: (ca.y + cb.y) / 2 + n.y * bend * len };
  const start = exitPoint(a, control, RELATION_GAP);
  const end = exitPoint(b, control, RELATION_GAP);
  const l = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  const m = { x: -(end.y - start.y) / l, y: (end.x - start.x) / l };
  const mid = { x: (start.x + end.x) / 2 + m.x * bend * l, y: (start.y + end.y) / 2 + m.y * bend * l };
  return { start, mid, end };
}

/** The bend read back from a three-point relationship as drawn. */
export function relationBend(points) {
  if (points.length !== 3) return null;
  const [[x0, y0], [x1, y1], [x2, y2]] = points;
  const len = Math.hypot(x2 - x0, y2 - y0);
  if (len < 1) return null;
  const n = { x: -(y2 - y0) / len, y: (x2 - x0) / len };
  return ((x1 - (x0 + x2) / 2) * n.x + (y1 - (y0 + y2) / 2) * n.y) / len;
}

/** Whether a topic dropped at point p lands on b's middle half. */
export function dropsOnto(p, b) {
  return p.x >= b.x && p.x <= b.x + b.w && Math.abs(p.y - (b.y + b.h / 2)) <= b.h / 4;
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Free spot inside view closest to its center, or right of everything when full. */
export function findFreeSpot(view, obstacles, size, gap) {
  const center = { x: view.x + view.w / 2, y: view.y + view.h / 2 };
  const free = c => {
    const b = { x: c.x - size.w / 2 - gap, y: c.y - size.h / 2 - gap, w: size.w + 2 * gap, h: size.h + 2 * gap };
    return !obstacles.some(o => overlaps(b, o));
  };
  if (!obstacles.length || free(center)) return center;
  const stepX = size.w / 4;
  const stepY = size.h / 4;
  const nx = Math.max(0, Math.floor((view.w - size.w) / 2 / stepX));
  const ny = Math.max(0, Math.floor((view.h - size.h) / 2 / stepY));
  const candidates = [];
  for (let i = -nx; i <= nx; i++) {
    for (let j = -ny; j <= ny; j++) candidates.push({ x: center.x + i * stepX, y: center.y + j * stepY });
  }
  candidates.sort((a, b) => Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y));
  const spot = candidates.find(free);
  if (spot) return spot;
  const right = Math.max(...obstacles.map(o => o.x + o.w));
  return { x: right + gap + size.w / 2, y: center.y };
}

/** Overall world bounds of everything the layout draws. */
export function boundsOfLayout(layout) {
  const boxes = [...layout.boxes.values(), ...layout.callouts.values()];
  for (const { frame, title } of layout.boundaries.values()) boxes.push(frame, title);
  for (const brace of layout.braces.values()) boxes.push(brace);
  if (!boxes.length) return { x: -100, y: -60, w: 200, h: 120 };
  const x = Math.min(...boxes.map(b => b.x));
  const y = Math.min(...boxes.map(b => b.y));
  return {
    x, y,
    w: Math.max(...boxes.map(b => b.x + b.w)) - x,
    h: Math.max(...boxes.map(b => b.y + b.h)) - y,
  };
}

/** Fit a world rectangle into a viewport with a comfortable margin. */
export function fitViewport(bounds, width, height, padding = 72) {
  const w = Math.max(1, width - padding * 2);
  const h = Math.max(1, height - padding * 2);
  const zoom = Math.min(1.35, Math.max(0.2, Math.min(w / Math.max(bounds.w, 1), h / Math.max(bounds.h, 1))));
  return {
    zoom,
    x: width / 2 - (bounds.x + bounds.w / 2) * zoom,
    y: height / 2 - (bounds.y + bounds.h / 2) * zoom,
  };
}

/** Pan only enough to bring a box inside the viewport margin. */
export function revealViewport(view, box, width, height, margin = 56) {
  const left = view.x + box.x * view.zoom;
  const top = view.y + box.y * view.zoom;
  const right = left + box.w * view.zoom;
  const bottom = top + box.h * view.zoom;
  let dx = 0;
  let dy = 0;
  if (left < margin) dx = margin - left;
  else if (right > width - margin) dx = width - margin - right;
  if (top < margin) dy = margin - top;
  else if (bottom > height - margin) dy = height - margin - bottom;
  return dx || dy ? { ...view, x: view.x + dx, y: view.y + dy } : view;
}
