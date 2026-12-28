import React, { useMemo, useState } from 'react';
import { searchableText } from './model.js';
import { themeOf } from './themes.js';
import { Icon } from './icons.jsx';
import { Button, IconButton, cx } from './ui.jsx';

function relativeTime(timestamp, now, t) {
  const minutes = Math.max(0, Math.floor((now - timestamp) / 60000));
  if (minutes < 1) return t('library.justNow');
  if (minutes < 60) return t('library.minutesAgo', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('library.hoursAgo', { count: hours });
  return t('library.daysAgo', { count: Math.floor(hours / 24) });
}

/** A miniature decorative diagram of one map's structure and palette. */
function MapThumb({ map }) {
  const theme = themeOf(map.theme);
  const branches = theme.branches;
  const structure = map.structure;
  const mode = structure === 'right' ? 'R' : structure === 'left' ? 'L' : 'B';
  const main = mode === 'B'
    ? [{ x: 15, y: 27 }, { x: 15, y: 53 }]
    : mode === 'R'
      ? [{ x: 42, y: 30 }, { x: 42, y: 52 }]
      : [{ x: 6, y: 30 }, { x: 6, y: 52 }];
  const rootX = mode === 'R' ? 20 : mode === 'L' ? 28 : 25;
  return (
    <svg className="mm-map-thumb" viewBox="0 0 58 40" width="58" height="40" aria-hidden="true">
      <rect x="0.5" y="0.5" width="57" height="39" rx="9" fill={theme.bg} stroke="var(--dsw-alias-border-l1)" />
      {main.map((p, i) => {
        const c = branches[i % branches.length];
        const leafX = mode === 'B' ? (i === 0 ? 42 : 9) : mode === 'R' ? 50 : 9;
        return (
          <g key={i}>
            <path d={`M ${rootX + 5} 20 C ${(rootX + leafX) / 2} 20, ${(rootX + leafX) / 2} ${p.y}, ${leafX} ${p.y}`}
              fill="none" stroke={c.stroke} strokeWidth="1.5" strokeLinecap="round" />
            <rect x={p.x - 5} y={p.y - 2.3} width="10" height="4.6" rx="2.3" fill={c.fill} stroke={c.stroke} strokeWidth="0.8" />
            <circle cx={rootX} cy="20" r="5.2" fill={theme.rootBg} />
            <circle cx={rootX} cy="20" r="1.45" fill={theme.rootText} />
            <circle cx={leafX} cy={p.y} r="1.35" fill={c.stroke} />
          </g>
        );
      })}
      {mode === 'B' && (
        <g>
          <path d={`M ${rootX} 20 C 36 20, 36 37, 44 37`} fill="none" stroke={branches[2 % branches.length].stroke} strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
          <circle cx="45" cy="37" r="1.5" fill={branches[2 % branches.length].stroke} />
        </g>
      )}
    </svg>
  );
}

function MapRow({ map, active, t, onSelect, onDuplicate, onDelete, now }) {
  return (
    <div className={cx('mm-map-row', active && 'is-active')}>
      <button
        type="button"
        className="mm-map-open"
        aria-current={active ? 'page' : undefined}
        aria-label={map.title || t('app.untitled')}
        onClick={() => onSelect(map.id)}
      >
        <MapThumb map={map} />
        <span className="mm-map-meta">
          <span className="mm-map-title">{map.title || t('app.untitled')}</span>
          <span className="mm-map-sub">
            {t('library.updated', { time: relativeTime(map.updatedAt, now, t) })}
            <span aria-hidden="true"> · </span>
            {t(`inspector.structure.${map.structure}`)}
          </span>
        </span>
      </button>
      <div className="mm-map-actions">
        <IconButton icon="duplicate" label={t('library.duplicate')} size={15} onClick={() => onDuplicate(map.id)} />
        <IconButton icon="trash" label={t('library.delete')} size={15} onClick={() => onDelete(map.id)} />
      </div>
    </div>
  );
}

export function LibraryPanel({
  maps, currentMapId, t, onNew, onOpenExport, onOpenHelp, onRequestDelete, onDuplicate, onClose, onSelect,
  storageLabel, storageError, storageBusy, storageTitle, storageHint,
}) {
  const [query, setQuery] = useState('');
  const now = Date.now();
  const ordered = useMemo(() => [...maps].sort((a, b) => b.updatedAt - a.updatedAt), [maps]);
  const filtered = query.trim()
    ? ordered.filter(map => searchableText(map).includes(query.trim().toLowerCase()))
    : ordered;
  return (
    <aside className="mm-library" aria-label={t('library.title')}>
      <header className="mm-panel-head">
        <div>
          <h2>{t('library.title')}</h2>
          <p>{t('library.count', { count: maps.length })}</p>
        </div>
        <IconButton icon="close" label={t('topbar.libraryHide')} size={16} onClick={onClose} />
      </header>

      <div className="mm-library-tools">
        <Button variant="primary" icon="plus" className="mm-new-map" onClick={onNew}>{t('library.new')}</Button>
        <label className="mm-search">
          <Icon name="search" size={15} />
          <input
            type="search"
            value={query}
            placeholder={t('library.search')}
            aria-label={t('library.search')}
            onChange={event => setQuery(event.target.value)}
          />
        </label>
      </div>

      <div className="mm-map-list" role="list">
        {filtered.map(map => (
          <div role="listitem" key={map.id}>
            <MapRow
              map={map}
              active={map.id === currentMapId}
              t={t}
              now={now}
              onSelect={onSelect}
              onDuplicate={onDuplicate}
              onDelete={onRequestDelete}
            />
          </div>
        ))}
        {!filtered.length ? (
          <div className="mm-map-empty">
            <Icon name="search" size={22} />
            <p>{t('library.noResults')}</p>
          </div>
        ) : null}
      </div>

      <footer className="mm-library-foot">
        <div
          className={cx('mm-save-note', storageError && 'is-error')}
          title={storageTitle}
          role={storageError ? 'alert' : 'status'}
          aria-live={storageError ? 'assertive' : 'polite'}
          aria-atomic="true"
        >
          <span className={cx('mm-save-dot', storageError && 'is-error', storageBusy && 'is-saving')} />
          <span>{storageLabel}</span>
        </div>
        <p className="mm-library-hint">{storageHint}</p>
        <div className="mm-library-links">
          <Button variant="soft" icon="export" size="sm" onClick={onOpenExport}>{t('library.importExport')}</Button>
          <Button variant="ghost" icon="keyboard" size="sm" onClick={onOpenHelp}>{t('library.shortcuts')}</Button>
        </div>
      </footer>
    </aside>
  );
}
