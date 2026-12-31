import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { copyText } from './clipboard.js';
import {
  bracePoints, calloutBox, edgePath, fitViewport, relationPoints, revealViewport, tailPoints,
} from './layout.js';
import {
  branchIndexOf, computeSides, hiddenCount, isSummary, mapToMarkdown, subtreeIds, visibleLine,
} from './model.js';
import {
  measureBoundaryTitle, measureCallout, measureMap, measureRelationLabel, measureTopicDraft, nodeKind,
  styleForNode, TEXT_STYLES,
} from './measure.js';
import { parseOutline } from './outline.js';
import { themeOf } from './themes.js';
import { normalizeImportedMaps } from './state.js';
import { Icon } from './icons.jsx';
import { Button, IconButton, cx } from './ui.jsx';

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.5;
const clampZoom = value => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));

function isTypingTarget(target) {
  return target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') !== null;
}

function isHex(color) {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
}

function withAlpha(color, alpha) {
  return isHex(color) ? `${color}${alpha}` : color;
}

function appearanceFor(map, node, theme, measured, state) {
  const kind = nodeKind(map, node);
  const style = styleForNode(map, node);
  const branchList = theme.branches;
  const branch = branchList[Math.max(0, branchIndexOf(map, node.id, measured.sides)) % branchList.length] ?? branchList[0];
  let bg;
  let color;
  let border;
  let borderWidth = style.borderWidth;
  if (kind === 'root') {
    bg = theme.rootBg;
    color = theme.rootText;
    border = theme.rootBorder;
  } else if (kind === 'main') {
    bg = branch.fill;
    color = branch.text;
    border = branch.stroke;
  } else if (kind === 'summary') {
    bg = theme.summaryBg;
    color = theme.summaryText;
    border = theme.summaryBorder;
  } else {
    bg = theme.cardBg;
    color = theme.cardText;
    border = branch.stroke;
  }
  const highlighted = !!node.highlighted && kind !== 'root' && kind !== 'summary';
  if (highlighted) {
    bg = theme.highlightBg;
    color = theme.highlightText;
    border = branch.stroke;
    borderWidth = 2;
  }
  const selected = state.selection.kind === 'topic' && state.selection.id === node.id;
  const multiSelected = !selected && kind !== 'summary' && node.id !== map.rootId && state.multi.includes(node.id);
  const shadows = [];
  if (multiSelected) shadows.push(`0 0 0 2px ${theme.bg}`, `0 0 0 3.5px ${branch.stroke}`);
  if (selected) shadows.push(`0 0 0 2px ${theme.bg}`, `0 0 0 4px ${theme.selection}`);
  if (highlighted) shadows.push(`0 0 0 6px ${theme.highlightHalo}`);
  shadows.push(kind === 'root' ? `0 18px 36px -22px ${theme.shadow}` : `0 5px 14px -9px ${theme.shadow}`);
  return {
    kind, style, branch, bg, color, border, borderWidth,
    textAlign: kind === 'leaf' || kind === 'summary' ? 'left' : 'center',
    justifyContent: kind === 'leaf' || kind === 'summary' ? 'flex-start' : 'center',
    boxShadow: shadows.join(', '),
    backgroundImage: highlighted ? 'none' : undefined,
  };
}

function computeDropHintAt(point, draggedId, map, measured) {
  const excluded = new Set(subtreeIds(map, draggedId));
  for (const node of Object.values(map.nodes)) {
    if (excluded.has(node.id)) continue;
    const box = measured.layout.boxes.get(node.id);
    if (!box) continue;
    if (point.x < box.x || point.x > box.x + box.w || point.y < box.y || point.y > box.y + box.h) continue;
    if (node.id === map.rootId) {
      return { type: 'onto', id: node.id, side: point.x < box.x + box.w / 2 ? 'L' : 'R' };
    }
    const rel = (point.y - (box.y + box.h / 2)) / box.h;
    if (isSummary(node) || Math.abs(rel) <= 0.29) return { type: 'onto', id: node.id };
    return { type: 'position', id: node.id, place: rel < 0 ? 'before' : 'after' };
  }
  return null;
}

function relationGeometry(map, measured, relation) {
  const a = measured.layout.boxes.get(relation.from);
  const b = measured.layout.boxes.get(relation.to);
  if (!a || !b) return null;
  const points = relationPoints(a, b, relation.bend);
  const anchor = {
    x: points.start.x * 0.25 + points.mid.x * 0.5 + points.end.x * 0.25,
    y: points.start.y * 0.25 + points.mid.y * 0.5 + points.end.y * 0.25,
  };
  return { ...points, anchor };
}

function InlineEditor({ editing, dispatch, t, surfaceRef, geometry, onOpenNote }) {
  const ref = useRef(null);
  const done = useRef(false);
  const isTopic = editing.kind === 'topic' || editing.kind === 'callout';
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.select();
  }, []);

  const focusSurface = () => {
    window.requestAnimationFrame(() => surfaceRef.current?.focus({ preventScroll: true }));
  };
  const finish = (action, focus) => {
    if (done.current) return;
    done.current = true;
    dispatch(action);
    if (focus) focusSurface();
  };
  const onKeyDown = event => {
    if (event.nativeEvent?.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'n') {
      if (editing.kind === 'topic' || editing.kind === 'callout') {
        event.preventDefault();
        event.stopPropagation();
        finish({ type: 'EDIT_COMMIT' }, false);
        onOpenNote?.(editing.id);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish({ type: 'EDIT_CANCEL' }, true);
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      finish({ type: 'EDIT_TAB', label: t('topic.new') }, !isTopic);
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      finish({ type: 'EDIT_COMMIT' }, true);
    }
  };
  return (
    <textarea
      ref={ref}
      className="mm-inline-editor"
      data-mm-interactive
      data-mm-editor
      aria-label={geometry.label}
      value={editing.draft}
      placeholder={geometry.placeholder}
      spellCheck
      wrap="soft"
      style={geometry.style}
      onChange={event => dispatch({ type: 'EDIT_CHANGE', draft: event.target.value })}
      onKeyDown={onKeyDown}
      onBlur={() => {
        if (done.current) return;
        done.current = true;
        dispatch({ type: 'EDIT_COMMIT' });
      }}
      onPointerDown={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
    />
  );
}

function NodeView({
  map, node, measured, theme, state, t, onNodePointerDown, onNodeDoubleClick, onOpenNote, badgeClick,
  hideText, dragPreview, dispatch, zoom,
}) {
  const box = measured.layout.boxes.get(node.id);
  if (!box) return null;
  const look = appearanceFor(map, node, theme, measured, state);
  const { style } = look;
  const side = measured.sides.get(node.id) ?? null;
  const count = node.folded ? hiddenCount(map, node.id) : 0;
  const label = node.text?.trim() ? node.text : t('canvas.topicPlaceholder');
  const selected = state.selection.kind === 'topic' && state.selection.id === node.id;
  const dragging = dragPreview?.nodeId === node.id;
  const noteMark = side === 'L' ? { left: -8, top: -8 } : { right: -8, top: -8 };
  const badgePos = side === 'L' ? { left: -30, top: box.h / 2 - 12 } : { right: -30, top: box.h / 2 - 12 };
  return (
    <div
      className={cx('mm-node', `is-${look.kind}`, selected && 'is-selected')}
      id={`mm-item-${node.id}`}
      data-mm-interactive
      data-mm-node={node.id}
      role="button"
      tabIndex={-1}
      aria-label={label}
      aria-current={selected ? 'true' : undefined}
      title={label}
      style={{
        left: box.x, top: box.y, width: box.w, height: box.h,
        background: look.bg, color: look.color, borderColor: look.border, borderWidth: look.borderWidth,
        borderRadius: style.radius, fontSize: style.fontSize, fontWeight: style.fontWeight,
        lineHeight: `${style.lineHeight}px`, padding: `${style.padY}px ${style.padX}px`,
        textAlign: look.textAlign,
        justifyContent: look.justifyContent,
        boxShadow: look.boxShadow,
        zIndex: dragging ? 80 : selected ? 5 : look.kind === 'root' ? 4 : undefined,
        opacity: dragging ? 0.86 : 1,
        transform: dragging ? `translate(${dragPreview.dx / zoom}px, ${dragPreview.dy / zoom}px)` : undefined,
        '--mm-contrast': look.kind === 'main' ? look.branch.fill : theme.cardBg,
        '--mm-note-bg': theme.highlightBg,
        '--mm-note-ink': theme.highlightText,
        '--mm-note-border': look.branch.stroke,
        '--mm-fold-bg': theme.cardBg,
        '--mm-fold-ink': look.branch.stroke,
        '--mm-fold-border': look.branch.stroke,
      }}
      onPointerDown={event => onNodePointerDown(event, node)}
      onDoubleClick={event => onNodeDoubleClick(event, node)}
    >
      {hideText ? null : (node.text?.trim()
        ? <span className="mm-node-text">{node.text}</span>
        : <span className="mm-node-placeholder">{t('canvas.topicPlaceholder')}</span>)}
      {node.note?.trim() ? (
        <button
          type="button"
          className="mm-note-mark"
          style={noteMark}
          data-mm-interactive
          data-mm-note-mark
          aria-label={t('canvas.noteMarker')}
          title={t('canvas.noteMarker')}
          onPointerDown={event => event.stopPropagation()}
          onClick={event => { event.stopPropagation(); onOpenNote(node.id); }}
          onDoubleClick={event => event.stopPropagation()}
        >
          <Icon name="note" size={11} strokeWidth={1.8} />
        </button>
      ) : null}
      {count > 0 ? (
        <button
          type="button"
          className="mm-fold-badge"
          style={badgePos}
          data-mm-interactive
          data-mm-fold-badge
          aria-label={t('canvas.expandHidden', { count })}
          title={t('canvas.expandHidden', { count })}
          onPointerDown={event => event.stopPropagation()}
          onClick={event => { event.stopPropagation(); badgeClick(event, node.id); }}
          onDoubleClick={event => event.stopPropagation()}
        >
          {count}
        </button>
      ) : null}
    </div>
  );
}

export function Canvas({ map, state, dispatch, t, onOpenNote, onOpenHelp }) {
  // Viewport and file metadata do not change geometry. Excluding them from
  // this memo keeps viewport saves from re-running the selected-topic reveal.
  const measured = useMemo(
    () => measureMap(map),
    [map.id, map.rootId, map.structure, map.nodes, map.boundaries],
  );
  const theme = themeOf(map.theme);
  const surfaceRef = useRef(null);
  const abortRef = useRef(null);
  const liveRef = useRef(null);
  const [view, setView] = useState(() => map.view && Number.isFinite(map.view.zoom) ? { ...map.view } : null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [dragPreview, setDragPreview] = useState(null);
  const [dropHint, setDropHint] = useState(null);
  const [panning, setPanning] = useState(false);
  const zoomRef = useRef(1);

  const focusSurfaceSoon = useCallback(() => {
    window.requestAnimationFrame(() => surfaceRef.current?.focus({ preventScroll: true }));
  }, []);

  // Measure the canvas box and keep it current as the surrounding columns resize.
  useLayoutEffect(() => {
    const element = surfaceRef.current;
    if (!element) return undefined;
    const update = () => {
      const rect = element.getBoundingClientRect();
      setSize(previous => (
        Math.abs(previous.w - rect.width) < 0.5 && Math.abs(previous.h - rect.height) < 0.5
          ? previous
          : { w: rect.width, h: rect.height }
      ));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!view && size.w > 0) setView(fitViewport(measured.bounds, size.w, size.h, 86));
  }, [view, size.w, size.h, measured.bounds]);

  useEffect(() => {
    const timer = window.setTimeout(() => surfaceRef.current?.focus({ preventScroll: true }), 40);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => () => { abortRef.current?.abort(); }, []);

  // Persist the viewport after the interaction settles. This never enters undo history.
  useEffect(() => {
    if (!view) return undefined;
    const timer = window.setTimeout(() => dispatch({ type: 'SET_VIEW', view }), 380);
    return () => window.clearTimeout(timer);
  }, [view, dispatch]);

  useEffect(() => {
    if (!view || !size.w) return;
    let box = null;
    if (state.selection.kind === 'topic') box = measured.layout.boxes.get(state.selection.id) ?? null;
    if (state.selection.kind === 'boundary') box = measured.layout.boundaries.get(state.selection.id)?.frame ?? null;
    if (!box) return;
    setView(previous => {
      if (!previous) return previous;
      const next = revealViewport(previous, box, size.w, size.h, 72);
      return next.x === previous.x && next.y === previous.y ? previous : next;
    });
  }, [state.selection.kind, state.selection.id, measured, size.w, size.h]);

  const fit = useCallback(() => {
    if (size.w > 0) setView(fitViewport(measured.bounds, size.w, size.h, 86));
    focusSurfaceSoon();
  }, [measured.bounds, size.w, size.h, focusSurfaceSoon]);

  const zoomAt = useCallback((factor, originX, originY) => {
    setView(previous => {
      if (!previous) return previous;
      const zoom = clampZoom(previous.zoom * factor);
      const ratio = zoom / previous.zoom;
      return { zoom, x: originX - (originX - previous.x) * ratio, y: originY - (originY - previous.y) * ratio };
    });
  }, []);

  const zoomBy = useCallback(factor => {
    zoomAt(factor, size.w / 2, size.h / 2);
    focusSurfaceSoon();
  }, [zoomAt, size.w, size.h, focusSurfaceSoon]);

  const getRect = () => surfaceRef.current?.getBoundingClientRect() ?? null;
  const live = liveRef.current = { map, measured, state, view, dispatch, theme, t };

  // Ctrl/⌘ + wheel zooms at the pointer; a plain wheel pans the canvas.
  useEffect(() => {
    const element = surfaceRef.current;
    if (!element) return undefined;
    const onWheel = event => {
      if (!liveRef.current.view) return;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const rect = element.getBoundingClientRect();
        setView(previous => {
          if (!previous) return previous;
          const factor = Math.exp(-event.deltaY * 0.0015);
          const zoom = clampZoom(previous.zoom * factor);
          const ratio = zoom / previous.zoom;
          const x = event.clientX - rect.left;
          const y = event.clientY - rect.top;
          return { zoom, x: x - (x - previous.x) * ratio, y: y - (y - previous.y) * ratio };
        });
      } else {
        event.preventDefault();
        setView(previous => previous ? { ...previous, x: previous.x - event.deltaX, y: previous.y - event.deltaY } : previous);
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  // Pan the canvas from any non-interactive surface point.
  const onSurfacePointerDown = event => {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest('[data-mm-interactive]')) return;
    if (!view) return;
    event.preventDefault();
    surfaceRef.current?.focus({ preventScroll: true });
    const base = { ...view };
    const start = { x: event.clientX, y: event.clientY };
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    let moved = false;
    setPanning(true);
    const move = moveEvent => {
      const dx = moveEvent.clientX - start.x;
      const dy = moveEvent.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) > 2) moved = true;
      setView({ ...base, x: base.x + dx, y: base.y + dy });
    };
    const end = () => {
      controller.abort();
      setPanning(false);
      if (abortRef.current === controller) abortRef.current = null;
    };
    window.addEventListener('pointermove', move, { signal: controller.signal });
    window.addEventListener('pointerup', end, { signal: controller.signal });
    window.addEventListener('pointercancel', end, { signal: controller.signal });
  };

  const selectTopic = (event, nodeId, allowDrag = true) => {
    if (event.button !== undefined && event.button !== 0) return;
    surfaceRef.current?.focus({ preventScroll: true });
    const additive = event.ctrlKey || event.metaKey;
    if (state.relatingFrom) {
      dispatch({ type: 'RELATE_TO', targetId: nodeId, label: t('relation.default') });
      return;
    }
    if (additive) {
      dispatch({ type: 'SELECT', kind: 'topic', id: nodeId, additive: true });
      return;
    }
    dispatch({ type: 'SELECT', kind: 'topic', id: nodeId });
    if (!allowDrag) return;
    // Drag begins only after a real movement so double-click and focus stay intact.
    const start = { x: event.clientX, y: event.clientY };
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    let dragging = false;
    let hint = null;
    const original = map.nodes[nodeId];
    if (!original || nodeId === map.rootId || isSummary(original)) return;
    const move = moveEvent => {
      const dx = moveEvent.clientX - start.x;
      const dy = moveEvent.clientY - start.y;
      if (!dragging && Math.hypot(dx, dy) < 5) return;
      if (!dragging) dragging = true;
      const current = liveRef.current;
      const rect = getRect();
      if (!current.view || !rect) return;
      const world = { x: (moveEvent.clientX - rect.left - current.view.x) / current.view.zoom, y: (moveEvent.clientY - rect.top - current.view.y) / current.view.zoom };
      hint = computeDropHintAt(world, nodeId, current.map, current.measured);
      setDragPreview({ nodeId, dx, dy });
      setDropHint(hint);
    };
    const end = (endEvent, cancelled = false) => {
      controller.abort();
      setDragPreview(null);
      setDropHint(null);
      if (abortRef.current === controller) abortRef.current = null;
      if (!dragging || cancelled) return;
      const current = liveRef.current;
      const rect = getRect();
      if (!current.view || !rect) return;
      if (hint) {
        current.dispatch({ type: 'DROP', nodeId, target: hint, errorKey: 'notice.cannotDrop' });
        return;
      }
      if (!current.map.autoAlign) {
        current.dispatch({
          type: 'DROP', nodeId,
          target: { type: 'offset', dx: (endEvent.clientX - start.x) / current.view.zoom, dy: (endEvent.clientY - start.y) / current.view.zoom },
          errorKey: 'notice.cannotDrop',
        });
        return;
      }
      const currentMapNow = current.map;
      const currentMeasured = current.measured;
      const dragged = currentMapNow.nodes[nodeId];
      const parent = dragged ? currentMapNow.nodes[dragged.parentId] : null;
      if (!parent) return;
      const side = currentMeasured.sides.get(nodeId) ?? 'R';
      const world = { x: (endEvent.clientX - rect.left - current.view.x) / current.view.zoom, y: (endEvent.clientY - rect.top - current.view.y) / current.view.zoom };
      const siblings = visibleLine(currentMapNow, parent.id, side, currentMeasured.sides)
        .filter(id => id !== nodeId && currentMeasured.layout.boxes.has(id));
      let best = null;
      let bestScore = Infinity;
      for (const id of siblings) {
        const b = currentMeasured.layout.boxes.get(id);
        const hdist = Math.max(0, b.x - world.x, world.x - (b.x + b.w));
        const score = Math.abs(b.y + b.h / 2 - world.y) + hdist * 1.6;
        if (hdist <= 170 && score < bestScore) {
          best = { id, box: b };
          bestScore = score;
        }
      }
      if (best) {
        current.dispatch({
          type: 'DROP', nodeId,
          target: { type: 'position', id: best.id, place: world.y < best.box.y + best.box.h / 2 ? 'before' : 'after' },
          errorKey: 'notice.cannotDrop',
        });
      }
    };
    window.addEventListener('pointermove', move, { signal: controller.signal });
    window.addEventListener('pointerup', event => end(event, false), { signal: controller.signal });
    window.addEventListener('pointercancel', event => end(event, true), { signal: controller.signal });
  };

  const onNodePointerDown = (event, node) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    selectTopic(event, node.id, true);
  };

  const onNodeDoubleClick = (event, node) => {
    event.stopPropagation();
    event.preventDefault();
    dispatch({ type: 'EDIT_BEGIN', kind: 'topic', id: node.id });
  };

  const selectSpecial = (event, kind, id) => {
    if (event.button !== undefined && event.button !== 0) return;
    event.stopPropagation();
    surfaceRef.current?.focus({ preventScroll: true });
    dispatch({ type: 'SELECT', kind, id });
  };

  const onCalloutPointerDown = (event, nodeId) => {
    event.stopPropagation();
    selectTopic(event, nodeId, false);
  };

  const onNoteButton = nodeId => {
    onOpenNote?.(nodeId);
  };

  const onBadgeClick = (event, nodeId) => {
    event.stopPropagation();
    dispatch({ type: 'TOGGLE_FOLD_NODE', id: nodeId });
    focusSurfaceSoon();
  };

  const startRelation = () => {
    if (state.relatingFrom) dispatch({ type: 'ESC_RELATE' });
    else if (state.selection.kind === 'topic') dispatch({ type: 'RELATE_START', id: state.selection.id });
  };

  const copySelectedMarkdown = async (cut = false) => {
    if (state.selection.kind !== 'topic') return;
    if (cut && state.selection.id === map.rootId) return;
    const markdown = mapToMarkdown(map, state.selection.id);
    const ok = await copyText(markdown);
    if (!ok) {
      dispatch({ type: 'NOTICE', key: 'notice.copyFailed', tone: 'error' });
      return;
    }
    if (cut) dispatch({ type: 'DELETE_SELECTION' });
    dispatch({ type: 'NOTICE', key: 'notice.copied' });
    focusSurfaceSoon();
  };

  const pasteOutlineText = text => {
    const raw = String(text ?? '').trim();
    if (!raw) return false;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const prepared = normalizeImportedMaps(parsed);
        if (prepared.maps.length) {
          dispatch({ type: 'IMPORT_MAPS', maps: prepared.maps, skipped: prepared.skipped });
          return true;
        }
        return false;
      }
    } catch {
      // Plain outline text, not JSON.
    }
    const items = parseOutline(raw);
    if (!items.length) return false;
    dispatch({ type: 'PASTE_OUTLINE', items });
    return true;
  };

  const navigate = (direction, extend = false) => {
    if (state.selection.kind !== 'topic' || !view) return;
    const currentId = state.selection.id;
    const boxes = measured.layout.boxes;
    const currentBox = boxes.get(currentId);
    if (!currentBox) return;
    const node = map.nodes[currentId];
    let target = null;
    if (node && (direction === 'up' || direction === 'down') && currentId !== map.rootId && !isSummary(node)) {
      const parent = map.nodes[node.parentId];
      if (parent) {
        const side = measured.sides.get(currentId) ?? 'R';
        const line = visibleLine(map, parent.id, side, measured.sides).filter(id => boxes.has(id));
        const index = line.indexOf(currentId);
        target = line[index + (direction === 'up' ? -1 : 1)] ?? null;
      }
    } else if (node && currentId !== map.rootId && !isSummary(node)) {
      const side = measured.sides.get(currentId) ?? 'R';
      if (direction === 'left') target = side === 'R' ? node.parentId : node.children.find(id => boxes.has(id)) ?? null;
      else target = side === 'R' ? node.children.find(id => boxes.has(id)) ?? null : node.parentId;
      if (target && !boxes.has(target)) target = null;
    }
    if (!target) {
      // Spatial fallback handles the root, summaries and edge cases.
      const cx = currentBox.x + currentBox.w / 2;
      const cy = currentBox.y + currentBox.h / 2;
      let best = Infinity;
      for (const [id, box] of boxes) {
        if (id === currentId) continue;
        const tx = box.x + box.w / 2 - cx;
        const ty = box.y + box.h / 2 - cy;
        let primary;
        let secondary;
        if (direction === 'left') { if (tx > -10) continue; primary = -tx; secondary = Math.abs(ty); }
        else if (direction === 'right') { if (tx < 10) continue; primary = tx; secondary = Math.abs(ty); }
        else if (direction === 'up') { if (ty > -10) continue; primary = -ty; secondary = Math.abs(tx); }
        else { if (ty < 10) continue; primary = ty; secondary = Math.abs(tx); }
        const score = primary + secondary * 1.9;
        if (score < best) { best = score; target = id; }
      }
    }
    if (!target) return;
    const targetNode = map.nodes[target];
    if (extend && targetNode && target !== map.rootId && !isSummary(targetNode)) {
      dispatch({ type: 'SELECT_EXTEND', id: target });
    } else {
      dispatch({ type: 'SELECT', kind: 'topic', id: target });
    }
  };

  const onKeyDown = event => {
    if (event.defaultPrevented || event.isComposing || isTypingTarget(event.target)) return;
    if (event.target instanceof Element && event.target.closest('button, a[href]')) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key;
    const selectedTopic = state.selection.kind === 'topic';
    const handled = action => {
      event.preventDefault();
      event.stopPropagation();
      action?.();
    };
    if (event.altKey && !mod) {
      if (key === 'ArrowUp') return handled(() => dispatch({ type: 'MOVE_SELECTION', up: true }));
      if (key === 'ArrowDown') return handled(() => dispatch({ type: 'MOVE_SELECTION', up: false }));
      if (key === 'ArrowLeft') return handled(() => dispatch({ type: 'CHANGE_LEVEL', direction: 'left' }));
      if (key === 'ArrowRight') return handled(() => dispatch({ type: 'CHANGE_LEVEL', direction: 'right' }));
      return;
    }
    if (mod) {
      const lower = key.toLowerCase();
      if (lower === 'z') return handled(() => dispatch({ type: event.shiftKey ? 'REDO' : 'UNDO' }));
      if (lower === 'y') return handled(() => dispatch({ type: 'REDO' }));
      if (lower === 'c' && selectedTopic) return handled(() => { void copySelectedMarkdown(false); });
      if (lower === 'x' && selectedTopic && state.selection.id !== map.rootId) return handled(() => { void copySelectedMarkdown(true); });
      if (lower === 'd') return handled(() => dispatch({ type: 'DUPLICATE_SELECTION', copySuffix: t('copySuffix') }));
      if (key === '/') return handled(() => dispatch({ type: 'TOGGLE_FOLD' }));
      if (event.shiftKey && lower === 'n' && selectedTopic) return handled(() => onOpenNote?.(state.selection.id));
      return;
    }
    if ((key === 'Tab' && !event.shiftKey) || key === 'Insert') {
      if (selectedTopic) return handled(() => dispatch({ type: 'ADD_CHILD', label: t('topic.new') }));
      return;
    }
    if (key === 'Enter') {
      if (state.selection.kind === 'boundary') return handled(() => dispatch({ type: 'EDIT_BEGIN', kind: 'boundary', id: state.selection.id }));
      if (state.selection.kind === 'relation') return handled(() => dispatch({ type: 'EDIT_BEGIN', kind: 'relation', id: state.selection.id }));
      if (selectedTopic) return handled(() => dispatch({ type: 'ADD_SIBLING', above: event.shiftKey, label: t('topic.new') }));
      return;
    }
    if (key === 'Delete' || key === 'Backspace') {
      return handled(() => dispatch({ type: 'DELETE_SELECTION' }));
    }
    if (key === 'F2' || key === ' ') {
      if (state.selection.kind === 'boundary' || state.selection.kind === 'relation') {
        return handled(() => dispatch({ type: 'EDIT_BEGIN', kind: state.selection.kind, id: state.selection.id }));
      }
      if (selectedTopic) return handled(() => dispatch({ type: 'EDIT_BEGIN', kind: 'topic', id: state.selection.id }));
      return;
    }
    if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight') {
      return handled(() => navigate(
        key === 'ArrowUp' ? 'up' : key === 'ArrowDown' ? 'down' : key === 'ArrowLeft' ? 'left' : 'right',
        event.shiftKey,
      ));
    }
    if (key === 'Escape') {
      if (state.relatingFrom) return handled(() => dispatch({ type: 'ESC_RELATE' }));
      return;
    }
    if (key === '?') return handled(() => onOpenHelp?.());
    if (key === 'f' && !event.shiftKey && !event.altKey) return handled(fit);
  };

  const onPaste = event => {
    if (isTypingTarget(event.target) || state.editing) return;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (pasteOutlineText(text)) event.preventDefault();
  };

  if (!view) {
    return (
      <div className="mm-surface" ref={surfaceRef} tabIndex={0} aria-label={t('canvas.aria')} role="application" />
    );
  }

  const boxes = measured.layout.boxes;
  const activeEditing = state.editing;
  const editingTopicId = activeEditing?.kind === 'topic' ? activeEditing.id : null;
  const editingCalloutId = activeEditing?.kind === 'callout' ? activeEditing.id : null;
  const editingBoundaryId = activeEditing?.kind === 'boundary' ? activeEditing.id : null;
  const editingRelationId = activeEditing?.kind === 'relation' ? activeEditing.id : null;
  const rootBox = boxes.get(map.rootId);
  const zoom = view.zoom;
  const selectedTopic = state.selection.kind === 'topic' ? map.nodes[state.selection.id] : null;
  const selectedIsSummary = selectedTopic ? isSummary(selectedTopic) : false;
  const selectedAllHighlighted = !!selectedTopic && state.multi.length > 0
    && state.multi.every(id => map.nodes[id]?.highlighted);
  const canAddSibling = !!selectedTopic && state.selection.id !== map.rootId && !selectedIsSummary;
  const canCallout = !!selectedTopic && !selectedIsSummary;
  const canDecorate = !!selectedTopic && state.selection.id !== map.rootId && !selectedIsSummary;
  const canDelete = state.selection.kind === 'boundary' || state.selection.kind === 'relation'
    || (selectedTopic && state.selection.id !== map.rootId);
  const mode = state.relatingFrom ? 'relating' : map.autoAlign ? 'auto' : 'free';
  let activeDescendant;
  let selectionMessage = '';
  if (state.selection.kind === 'topic') {
    const selectedNode = map.nodes[state.selection.id];
    if (selectedNode && boxes.has(selectedNode.id)) activeDescendant = `mm-item-${selectedNode.id}`;
    if (selectedNode) {
      const kind = selectedNode.id === map.rootId
        ? t('inspector.central')
        : isSummary(selectedNode) ? t('inspector.summary') : t('inspector.topic');
      const text = selectedNode.text || t('canvas.topicPlaceholder');
      selectionMessage = state.multi.length > 1 && !isSummary(selectedNode)
        ? t('a11y.selectionMulti', { kind, text, count: state.multi.length })
        : t('a11y.selection', { kind, text });
    }
  } else if (state.selection.kind === 'boundary') {
    const boundary = map.boundaries[state.selection.id];
    if (boundary) {
      if (measured.layout.boundaries.has(boundary.id)) activeDescendant = `mm-item-b-${boundary.id}`;
      selectionMessage = t('a11y.selection', { kind: t('inspector.boundary'), text: boundary.title || t('canvas.boundaryPlaceholder') });
    }
  } else if (state.selection.kind === 'relation') {
    const relation = map.relations[state.selection.id];
    if (relation) {
      if (relationGeometry(map, measured, relation)) activeDescendant = `mm-item-r-${relation.id}`;
      selectionMessage = t('a11y.selection', { kind: t('inspector.relation'), text: relation.label || t('canvas.relationPlaceholder') });
    }
  }

  // Editing overlay geometry follows the same measurement as the displayed map.
  let editor = null;
  if (activeEditing) {
    let geometry = null;
    const draft = activeEditing.draft ?? '';
    if (activeEditing.kind === 'topic') {
      const node = map.nodes[activeEditing.id];
      const box = boxes.get(activeEditing.id);
      if (node && box) {
        const m = measureTopicDraft(map, node, draft);
        const side = measured.sides.get(node.id) ?? null;
        const look = appearanceFor(map, node, theme, measured, state);
        const left = side === 'L' ? box.x + box.w - m.w : side === 'R' ? box.x : box.x + box.w / 2 - m.w / 2;
        geometry = {
          left, top: box.y + box.h / 2 - m.h / 2, width: m.w, height: m.h,
          label: t('a11y.topicEditor'), placeholder: t('canvas.topicPlaceholder'),
          style: {
            background: look.bg, color: look.color, borderColor: theme.selection, borderWidth: look.borderWidth,
            borderRadius: look.style.radius, fontSize: look.style.fontSize, fontWeight: look.style.fontWeight,
            lineHeight: `${look.style.lineHeight}px`, padding: `${look.style.padY}px ${look.style.padX}px`,
            textAlign: look.textAlign,
          },
        };
      }
    } else if (activeEditing.kind === 'callout') {
      const node = map.nodes[activeEditing.id];
      const topicBox = boxes.get(activeEditing.id);
      if (node && topicBox) {
        const m = measureCallout(draft);
        const bubble = calloutBox(topicBox, m, measured.sides.get(node.id) ?? null);
        geometry = {
          left: bubble.x, top: bubble.y, width: m.w, height: m.h,
          label: t('a11y.calloutEditor'), placeholder: t('canvas.calloutPlaceholder'),
          style: {
            background: theme.calloutBg, color: theme.calloutText, borderColor: theme.calloutBorder, borderWidth: 1,
            borderRadius: TEXT_STYLES.callout.radius, fontSize: TEXT_STYLES.callout.fontSize, fontWeight: TEXT_STYLES.callout.fontWeight,
            lineHeight: `${TEXT_STYLES.callout.lineHeight}px`, padding: `${TEXT_STYLES.callout.padY}px ${TEXT_STYLES.callout.padX}px`,
          },
        };
      }
    } else if (activeEditing.kind === 'boundary') {
      const titleBox = measured.layout.boundaries.get(activeEditing.id)?.title;
      const boundary = map.boundaries[activeEditing.id];
      if (titleBox && boundary) {
        const m = measureBoundaryTitle(draft);
        geometry = {
          left: titleBox.x, top: titleBox.y, width: m.w, height: m.h,
          label: t('a11y.boundaryEditor'), placeholder: t('canvas.boundaryPlaceholder'),
          style: {
            background: theme.boundaryTitleBg, color: theme.boundaryTitleText, borderColor: theme.selection, borderWidth: 1.5,
            borderRadius: TEXT_STYLES.boundaryTitle.radius, fontSize: TEXT_STYLES.boundaryTitle.fontSize,
            fontWeight: TEXT_STYLES.boundaryTitle.fontWeight, lineHeight: `${TEXT_STYLES.boundaryTitle.lineHeight}px`,
            padding: `${TEXT_STYLES.boundaryTitle.padY}px ${TEXT_STYLES.boundaryTitle.padX}px`,
          },
        };
      }
    } else if (activeEditing.kind === 'relation') {
      const relation = map.relations[activeEditing.id];
      const points = relation && relationGeometry(map, measured, relation);
      if (points) {
        const m = measureRelationLabel(draft);
        geometry = {
          left: points.anchor.x - m.w / 2, top: points.anchor.y - m.h / 2, width: m.w, height: m.h,
          label: t('a11y.relationEditor'), placeholder: t('canvas.relationPlaceholder'),
          style: {
            background: theme.relationLabelBg, color: theme.relationLabelText, borderColor: theme.relation, borderWidth: 1.5,
            borderRadius: TEXT_STYLES.relationLabel.radius, fontSize: TEXT_STYLES.relationLabel.fontSize,
            fontWeight: TEXT_STYLES.relationLabel.fontWeight, lineHeight: `${TEXT_STYLES.relationLabel.lineHeight}px`,
            padding: `${TEXT_STYLES.relationLabel.padY}px ${TEXT_STYLES.relationLabel.padX}px`,
          },
        };
      }
    }
    if (geometry) {
      editor = (
        <InlineEditor
          key={`${activeEditing.kind}:${activeEditing.id}`}
          editing={activeEditing}
          dispatch={dispatch}
          t={t}
          surfaceRef={surfaceRef}
          onOpenNote={onNoteButton}
          geometry={{
            ...geometry,
            style: {
              left: geometry.left, top: geometry.top, width: geometry.width, height: geometry.height,
              ...geometry.style,
            },
          }}
        />
      );
    }
  }

  return (
    <div
      ref={surfaceRef}
      className={cx('mm-surface', panning && 'is-panning', dragPreview && 'is-dragging')}
      tabIndex={0}
      role="application"
      aria-label={t('canvas.aria')}
      aria-activedescendant={activeDescendant}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onPointerDown={onSurfacePointerDown}
    >
      <div
        className="mm-grid-layer"
        style={{
          backgroundImage: `radial-gradient(circle, ${theme.grid} 1px, transparent 1.25px)`,
          backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
          backgroundColor: theme.bg,
        }}
      />
      <div className="mm-sr-only" role="status" aria-live="polite" aria-atomic="true">{selectionMessage}</div>
      <svg className="mm-svg" aria-hidden="true">
        <g transform={`translate(${view.x} ${view.y}) scale(${zoom})`}>
          {/* Boundary frames sit under the map. */}
          {[...measured.layout.boundaries.entries()].map(([id, { frame }]) => {
            const selected = state.selection.kind === 'boundary' && state.selection.id === id;
            return (
              <g key={`frame-${id}`}>
                <rect
                  x={frame.x} y={frame.y} width={frame.w} height={frame.h} rx={14}
                  fill={theme.boundaryFill} stroke={selected ? theme.selection : theme.boundaryBorder}
                  strokeWidth={selected ? 2.3 : 1.5} strokeDasharray="7 6" pointerEvents="none"
                />
                <rect
                  x={frame.x} y={frame.y} width={frame.w} height={frame.h} rx={14}
                  id={`mm-item-b-${id}`}
                  fill="transparent" data-mm-interactive style={{ pointerEvents: 'all', cursor: 'pointer' }}
                  role="button" aria-label={map.boundaries[id]?.title || t('canvas.boundaryPlaceholder')}
                  aria-current={selected ? 'true' : undefined}
                  onPointerDown={event => selectSpecial(event, 'boundary', id)}
                  onDoubleClick={event => { event.stopPropagation(); dispatch({ type: 'EDIT_BEGIN', kind: 'boundary', id }); }}
                />
              </g>
            );
          })}

          {/* Braces under summaries. */}
          {[...measured.layout.braces.entries()].map(([id, brace]) => {
            const points = bracePoints(brace);
            const d = points.map(([x, y], i) => `${i ? 'L' : 'M'} ${brace.x + x} ${brace.y + y}`).join(' ');
            const summary = map.nodes[id];
            return (
              <g key={`brace-${id}`}>
                <path d={d} fill="none" stroke={theme.summaryBorder} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" pointerEvents="none" />
                <path
                  d={d} fill="none" stroke="transparent" strokeWidth={14} data-mm-interactive
                  style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                  onPointerDown={event => selectSpecial(event, 'topic', id)}
                  onDoubleClick={event => { event.stopPropagation(); if (summary) dispatch({ type: 'EDIT_BEGIN', kind: 'topic', id }); }}
                />
              </g>
            );
          })}

          {/* Topic connectors. */}
          {Object.values(map.nodes).filter(node => node.id !== map.rootId && !isSummary(node)).map(node => {
            const parentBox = boxes.get(node.parentId);
            const childBox = boxes.get(node.id);
            if (!parentBox || !childBox) return null;
            const side = measured.sides.get(node.id) ?? 'R';
            const branch = theme.branches[Math.max(0, branchIndexOf(map, node.id, measured.sides)) % theme.branches.length];
            const isMain = node.parentId === map.rootId;
            return (
              <path
                key={`edge-${node.id}`}
                d={edgePath(parentBox, childBox, side)}
                fill="none" stroke={branch.stroke} strokeWidth={isMain ? 2.4 : 1.5}
                strokeLinecap="round" opacity={isMain ? 0.92 : 0.78} pointerEvents="none"
              />
            );
          })}

          {/* Relationship arrows. */}
          {Object.values(map.relations).map(relation => {
            const geometry = relationGeometry(map, measured, relation);
            if (!geometry) return null;
            const { start, mid, end, anchor } = geometry;
            const dx = end.x - mid.x;
            const dy = end.y - mid.y;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len;
            const uy = dy / len;
            const tip = { x: end.x, y: end.y };
            const base = { x: end.x - ux * 11, y: end.y - uy * 11 };
            const left = { x: base.x - uy * 4.9, y: base.y + ux * 4.9 };
            const right = { x: base.x + uy * 4.9, y: base.y - ux * 4.9 };
            const d = `M ${start.x} ${start.y} Q ${mid.x} ${mid.y} ${end.x} ${end.y}`;
            const selected = state.selection.kind === 'relation' && state.selection.id === relation.id;
            return (
              <g key={`relation-${relation.id}`}>
                <path d={d} fill="none" stroke={selected ? theme.selection : theme.relation} strokeWidth={selected ? 2.3 : 1.8} strokeLinecap="round" pointerEvents="none" />
                <polygon
                  points={`${tip.x},${tip.y} ${left.x},${left.y} ${right.x},${right.y}`}
                  fill={selected ? theme.selection : theme.relation} pointerEvents="none"
                />
                <path
                  d={d} fill="none" stroke="transparent" strokeWidth={15} data-mm-interactive
                  id={`mm-item-r-${relation.id}`}
                  role="button" aria-label={relation.label || t('canvas.relationPlaceholder')}
                  aria-current={selected ? 'true' : undefined}
                  style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                  onPointerDown={event => selectSpecial(event, 'relation', relation.id)}
                  onDoubleClick={event => { event.stopPropagation(); dispatch({ type: 'EDIT_BEGIN', kind: 'relation', id: relation.id }); }}
                />
              </g>
            );
          })}

          {/* Callout tails. */}
          {[...measured.layout.callouts.entries()].map(([nodeId, bubble]) => {
            const topicBox = boxes.get(nodeId);
            if (!topicBox) return null;
            const tail = tailPoints(bubble, topicBox);
            const points = tail.points.map(([x, y]) => `${tail.x + x},${tail.y + y}`).join(' ');
            return <polygon key={`tail-${nodeId}`} points={points} fill={theme.calloutBg} stroke={theme.calloutBorder} strokeWidth={0.8} pointerEvents="none" />;
          })}
        </g>
      </svg>

      <div className="mm-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${zoom})` }}>
        {/* Boundary title tabs. */}
        {Object.values(map.boundaries).map(boundary => {
          const titleBox = measured.layout.boundaries.get(boundary.id)?.title;
          if (!titleBox || editingBoundaryId === boundary.id) return null;
          const style = TEXT_STYLES.boundaryTitle;
          const selected = state.selection.kind === 'boundary' && state.selection.id === boundary.id;
          return (
            <div
              key={`btitle-${boundary.id}`}
              className="mm-boundary-title"
              data-mm-interactive
              style={{
                left: titleBox.x, top: titleBox.y, width: titleBox.w, height: titleBox.h,
                background: theme.boundaryTitleBg, color: theme.boundaryTitleText,
                borderColor: selected ? theme.selection : theme.boundaryBorder,
                borderWidth: selected ? 1.7 : 1, borderRadius: style.radius,
                fontSize: style.fontSize, fontWeight: style.fontWeight, lineHeight: `${style.lineHeight}px`,
                padding: `${style.padY}px ${style.padX}px`,
                boxShadow: selected ? `0 0 0 3px ${withAlpha(theme.selection, '33')}` : undefined,
              }}
              role="button" tabIndex={-1}
              aria-label={boundary.title?.trim() ? boundary.title : t('canvas.boundaryPlaceholder')}
              onPointerDown={event => selectSpecial(event, 'boundary', boundary.id)}
              onDoubleClick={event => { event.stopPropagation(); dispatch({ type: 'EDIT_BEGIN', kind: 'boundary', id: boundary.id }); }}
            >
              {boundary.title?.trim() ? boundary.title : <span className="mm-placeholder">{t('canvas.boundaryPlaceholder')}</span>}
            </div>
          );
        })}

        {/* Topic nodes. */}
        {Object.values(map.nodes).map(node => (
          <NodeView
            key={node.id}
            map={map}
            node={node}
            measured={measured}
            theme={theme}
            state={state}
            t={t}
            onNodePointerDown={onNodePointerDown}
            onNodeDoubleClick={onNodeDoubleClick}
            onOpenNote={onNoteButton}
            badgeClick={onBadgeClick}
            hideText={editingTopicId === node.id}
            dragPreview={dragPreview}
            dispatch={dispatch}
            zoom={zoom}
          />
        ))}

        {/* Callout bubbles. */}
        {[...measured.layout.callouts.entries()].map(([nodeId, bubble]) => {
          if (editingCalloutId === nodeId) return null;
          const node = map.nodes[nodeId];
          if (!node) return null;
          const style = TEXT_STYLES.callout;
          return (
            <div
              key={`callout-${nodeId}`}
              className="mm-callout"
              data-mm-interactive
              style={{
                left: bubble.x, top: bubble.y, width: bubble.w, height: bubble.h,
                background: theme.calloutBg, color: theme.calloutText, borderColor: theme.calloutBorder,
                borderWidth: 1, borderRadius: style.radius, fontSize: style.fontSize,
                fontWeight: style.fontWeight, lineHeight: `${style.lineHeight}px`,
                padding: `${style.padY}px ${style.padX}px`,
              }}
              role="button" tabIndex={-1}
              aria-label={node.callout || t('canvas.calloutPlaceholder')}
              onPointerDown={event => onCalloutPointerDown(event, nodeId)}
              onDoubleClick={event => { event.stopPropagation(); dispatch({ type: 'EDIT_BEGIN', kind: 'callout', id: nodeId }); }}
            >
              {node.callout}
            </div>
          );
        })}

        {/* Relationship labels. */}
        {Object.values(map.relations).map(relation => {
          if (!relation.label?.trim() || editingRelationId === relation.id) return null;
          const geometry = relationGeometry(map, measured, relation);
          if (!geometry) return null;
          const m = measureRelationLabel(relation.label);
          const style = TEXT_STYLES.relationLabel;
          const selected = state.selection.kind === 'relation' && state.selection.id === relation.id;
          return (
            <div
              key={`rlabel-${relation.id}`}
              className="mm-relation-label"
              data-mm-interactive
              style={{
                left: geometry.anchor.x - m.w / 2, top: geometry.anchor.y - m.h / 2, width: m.w, height: m.h,
                background: theme.relationLabelBg, color: theme.relationLabelText, borderColor: selected ? theme.selection : theme.relation,
                borderWidth: selected ? 1.5 : 1, borderRadius: style.radius, fontSize: style.fontSize,
                fontWeight: style.fontWeight, lineHeight: `${style.lineHeight}px`,
                padding: `${style.padY}px ${style.padX}px`,
                boxShadow: selected ? `0 0 0 3px ${withAlpha(theme.selection, '2b')}` : undefined,
              }}
              role="button" tabIndex={-1} aria-label={relation.label}
              onPointerDown={event => selectSpecial(event, 'relation', relation.id)}
              onDoubleClick={event => { event.stopPropagation(); dispatch({ type: 'EDIT_BEGIN', kind: 'relation', id: relation.id }); }}
            >
              {relation.label}
            </div>
          );
        })}

        {/* Drop feedback. */}
        {dropHint && (() => {
          if (dropHint.type === 'onto') {
            const box = boxes.get(dropHint.id);
            if (!box) return null;
            return (
              <div className="mm-drop-ring" style={{
                left: box.x - 5, top: box.y - 5, width: box.w + 10, height: box.h + 10,
                borderColor: theme.selection, background: withAlpha(theme.selection, '14'),
              }} />
            );
          }
          const targetBox = boxes.get(dropHint.id);
          if (!targetBox) return null;
          const y = dropHint.place === 'before' ? targetBox.y - 6 : targetBox.y + targetBox.h + 3;
          return (
            <div className="mm-drop-line" style={{
              left: targetBox.x - 4, top: y, width: targetBox.w + 8,
              background: theme.selection, boxShadow: `0 0 0 3px ${withAlpha(theme.selection, '24')}`,
            }} />
          );
        })()}

        {editor}
      </div>

      <div
        className="mm-toolbar"
        data-mm-interactive
        onPointerDown={event => event.stopPropagation()}
        onMouseDown={event => {
          if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
        }}
      >
        <Button
          variant="primary" size="sm" icon="child" title={`${t('toolbar.childHint')}`}
          aria-keyshortcuts="Tab" disabled={!selectedTopic}
          onClick={() => dispatch({ type: 'ADD_CHILD', label: t('topic.new') })}
        >{t('toolbar.child')}</Button>
        <Button
          variant="soft" size="sm" icon="sibling" title={t('toolbar.siblingHint')}
          aria-keyshortcuts="Enter" disabled={!canAddSibling}
          onClick={() => dispatch({ type: 'ADD_SIBLING', above: false, label: t('topic.new') })}
        >{t('toolbar.sibling')}</Button>
        <span className="mm-toolbar-divider" aria-hidden="true" />
        <Button
          variant="ghost" size="sm" icon="note" title={t('toolbar.noteHint')}
          aria-keyshortcuts="Control+Shift+N Meta+Shift+N" disabled={!selectedTopic}
          onClick={() => onNoteButton(state.selection.id)}
        >{t('toolbar.note')}</Button>
        <Button
          variant="ghost" size="sm" icon="callout" title={t('toolbar.calloutHint')} disabled={!canCallout}
          onClick={() => dispatch({ type: 'ADD_CALLOUT', label: t('callout.default') })}
        >{t('toolbar.callout')}</Button>
        <Button
          variant="ghost" size="sm" icon="summary" title={t('toolbar.summaryHint')} disabled={!canDecorate}
          onClick={() => dispatch({ type: 'CREATE_SUMMARY', label: t('summary.default') })}
        >{t('toolbar.summary')}</Button>
        <Button
          variant="ghost" size="sm" icon="boundary" title={t('toolbar.boundaryHint')} disabled={!canDecorate}
          onClick={() => dispatch({ type: 'CREATE_BOUNDARY', title: t('boundary.default') })}
        >{t('toolbar.boundary')}</Button>
        <Button
          variant={state.relatingFrom ? 'primary' : 'ghost'} size="sm" icon="relation"
          title={state.relatingFrom ? t('toolbar.relateCancelHint') : t('toolbar.relationHint')}
          active={!!state.relatingFrom} disabled={!selectedTopic && !state.relatingFrom}
          onClick={startRelation}
        >{state.relatingFrom ? t('toolbar.relateCancel') : t('toolbar.relation')}</Button>
        <Button
          variant="ghost" size="sm" icon="highlight" title={t('toolbar.highlightHint')}
          active={selectedAllHighlighted} disabled={!canDecorate}
          onClick={() => dispatch({ type: 'TOGGLE_HIGHLIGHT' })}
        >{t('toolbar.highlight')}</Button>
        <span className="mm-toolbar-divider" aria-hidden="true" />
        <Button
          variant="ghost" size="sm" icon="trash" title={t('toolbar.deleteHint')} disabled={!canDelete}
          onClick={() => dispatch({ type: 'DELETE_SELECTION' })}
        >{t('toolbar.delete')}</Button>
      </div>

      {state.relatingFrom ? (
        <div className="mm-relate-banner" role="status">
          <Icon name="relation" size={15} />
          <span>{t('canvas.relateMode', { text: map.nodes[state.relatingFrom]?.text || t('canvas.topicPlaceholder') })}</span>
          <button type="button" className="mm-banner-cancel" onClick={() => dispatch({ type: 'ESC_RELATE' })}>
            {t('toolbar.relateCancel')}
          </button>
        </div>
      ) : null}

      <div
        className="mm-zoom"
        data-mm-interactive
        onPointerDown={event => event.stopPropagation()}
        onMouseDown={event => {
          if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
        }}
      >
        <IconButton icon="minus" label={t('canvas.zoomOut')} size={16} variant="surface" onClick={() => zoomBy(1 / 1.2)} />
        <button type="button" className="mm-zoom-value" onClick={fit} title={t('canvas.fitHint')} aria-label={t('canvas.fitHint')}>
          {Math.round(view.zoom * 100)}%
        </button>
        <IconButton icon="plus" label={t('canvas.zoomIn')} size={16} variant="surface" onClick={() => zoomBy(1.2)} />
        <span className="mm-zoom-divider" aria-hidden="true" />
        <IconButton icon="fit" label={t('canvas.fit')} size={16} variant="surface" onClick={fit} />
      </div>

      <button
        type="button"
        className={cx('mm-mode-chip', map.autoAlign && 'is-auto')}
        data-mm-interactive
        title={map.autoAlign ? t('canvas.autoAlignOn') : t('canvas.autoAlignOff')}
        aria-pressed={map.autoAlign}
        onMouseDown={event => event.preventDefault()}
        onClick={() => { dispatch({ type: 'SET_AUTO_ALIGN', value: !map.autoAlign }); focusSurfaceSoon(); }}
      >
        <span className="mm-mode-dot" aria-hidden="true" />
        {map.autoAlign ? t('canvas.autoAlignOn') : t('canvas.autoAlignOff')}
      </button>

      <div className="mm-hints" aria-hidden="true"><Icon name="keyboard" size={13} /><span>{t('canvas.hint')}</span></div>
    </div>
  );
}
