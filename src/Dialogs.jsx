import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createMapFromOutline, mapToMarkdown } from './model.js';
import { parseOutline } from './outline.js';
import { mapForDisk } from './state.js';
import { themeOf, THEME_IDS } from './themes.js';
import { createTemplate, TEMPLATE_IDS, templateTitle } from './templates.js';
import { copyText } from './clipboard.js';
import { Icon } from './icons.jsx';
import { mindmapFileApi } from './fileClient.js';
import { Button, Dialog, IconButton, Kbd } from './ui.jsx';

const TEMPLATE_LOOK = {
  blank: { theme: 'classic', structure: 'balanced' },
  project: { theme: 'ocean', structure: 'balanced' },
  weekly: { theme: 'pastel', structure: 'balanced' },
  decision: { theme: 'forest', structure: 'balanced' },
  welcome: { theme: 'classic', structure: 'balanced' },
};

function TemplateThumb({ id }) {
  const look = TEMPLATE_LOOK[id] ?? TEMPLATE_LOOK.blank;
  const palette = themeOf(look.theme);
  const branches = palette.branches;
  const main = id === 'blank' ? [] : [
    { x: 17, y: 22, leaves: 2, color: branches[0] },
    { x: 17, y: 47, leaves: 2, color: branches[1] },
    { x: 67, y: 22, leaves: 1, color: branches[2] },
    { x: 67, y: 47, leaves: 1, color: branches[3] },
  ];
  return (
    <svg viewBox="0 0 100 70" className="mm-template-art" aria-hidden="true">
      <rect width="100" height="70" rx="12" fill={palette.bg} />
      {main.map((item, index) => {
        const rootX = 50;
        const rootY = 35;
        return (
          <g key={index}>
            <path d={`M ${rootX} ${rootY} C ${(rootX + item.x) / 2} ${rootY}, ${(rootX + item.x) / 2} ${item.y}, ${item.x} ${item.y}`}
              fill="none" stroke={item.color.stroke} strokeWidth="1.6" opacity="0.8" />
            <rect x={item.x - 11} y={item.y - 3.2} width="22" height="6.4" rx="3.2" fill={item.color.fill} stroke={item.color.stroke} strokeWidth="0.8" />
            {Array.from({ length: item.leaves }).map((_, leafIndex) => {
              const dx = item.x < 50 ? -1 : 1;
              const leafY = item.y + (leafIndex === 0 ? -6 : 6);
              return (
                <g key={leafIndex}>
                  <path d={`M ${item.x + dx * 11} ${item.y} L ${item.x + dx * 21} ${leafY}`} stroke={item.color.stroke} strokeWidth="0.9" opacity="0.65" />
                  <circle cx={item.x + dx * 22} cy={leafY} r="1.8" fill={item.color.stroke} />
                </g>
              );
            })}
          </g>
        );
      })}
      <circle cx="50" cy="35" r="9" fill={palette.rootBg} />
      <circle cx="47.2" cy="35" r="1.35" fill={palette.rootText} />
      <circle cx="52.8" cy="35" r="1.35" fill={palette.rootText} />
    </svg>
  );
}

export function TemplateDialog({ open, onClose, onPick, t, Portal }) {
  return (
    <Dialog open={open} onClose={onClose} title={t('dialog.templates.title')} description={t('dialog.templates.body')}
      Portal={Portal} width={820} closeLabel={t('common.close')}>
      <div className="mm-template-grid">
        {TEMPLATE_IDS.map((id, index) => (
          <button
            key={id}
            type="button"
            className="mm-template-card"
            data-autofocus={index === 0 ? '' : undefined}
            onClick={() => onPick(id)}
          >
            <TemplateThumb id={id} />
            <span className="mm-template-title">{templateTitle(id, t)}</span>
            <span className="mm-template-desc">{t(`template.${id}.desc`)}</span>
          </button>
        ))}
      </div>
      <p className="mm-dialog-note">{t('dialog.templates.tip')}</p>
    </Dialog>
  );
}

function safeFilename(title) {
  return (title || 'mindmap').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'mindmap';
}

function downloadText(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function fileActionErrorText(reason, t) {
  if (reason?.code === 'picker-unavailable') return t('fileError.pickerUnavailable');
  if (reason?.code === 'picker-failed') return t('fileError.pickerFailed');
  return reason instanceof Error ? reason.message : t('notice.importFileFailed');
}

function formatEditedTime(mtimeMs) {
  if (!Number.isFinite(mtimeMs)) return '';
  const date = new Date(mtimeMs);
  if (Number.isNaN(date.getTime())) return '';
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ExportDialog({
  open, onClose, map, mapCount, state, dispatch, t, Portal, workspaceDir, onImportPath,
}) {
  const [outline, setOutline] = useState('');
  const [error, setError] = useState('');
  const [pathError, setPathError] = useState('');
  const [importing, setImporting] = useState(false);
  const selectedTopic = state.selection.kind === 'topic';
  const mapTitle = map?.title || t('app.untitled');

  const notify = (key, tone = 'info', params) => dispatch({ type: 'NOTICE', key, tone, params });

  const copyMarkdown = async () => {
    const ok = await copyText(mapToMarkdown(map));
    notify(ok ? 'notice.markdownCopied' : 'notice.copyFailed', ok ? 'info' : 'error');
  };
  const exportJson = () => {
    downloadText(`mindmap-${safeFilename(map.title)}.json`, JSON.stringify(mapForDisk(map), null, 2), 'application/json');
    notify('notice.downloadStarted');
  };
  const exportLibrary = () => {
    downloadText('mindmap-library.json', JSON.stringify({
      version: 1,
      currentMapId: state.library.currentMapId,
      maps: state.library.maps.map(mapForDisk),
    }, null, 2), 'application/json');
    notify('notice.downloadStarted');
  };
  const exportMarkdown = () => {
    downloadText(`mindmap-${safeFilename(map.title)}.md`, `${mapToMarkdown(map)}\n`, 'text/markdown');
    notify('notice.downloadStarted');
  };
  // The primary import action opens the Host's system file dialog, then reads
  // the chosen path through the existing import flow (which keeps it bound).
  const pickAndImport = async () => {
    if (importing) return;
    setPathError('');
    setImporting(true);
    try {
      const picked = await mindmapFileApi.pick({ workspaceDir, title: t('dialog.export.pickTitle') });
      if (!picked || picked.cancelled || !picked.path) return;
      await onImportPath?.(picked.path);
      onClose();
    } catch (reason) {
      setPathError(fileActionErrorText(reason, t));
    } finally {
      setImporting(false);
    }
  };
  const importOutline = mode => {
    const items = parseOutline(outline);
    if (!items.length) {
      setError(t('notice.pasteEmpty'));
      return;
    }
    setError('');
    if (mode === 'new') {
      const title = (items[0]?.text || t('dialog.export.newMapTitle')).replace(/\s+/g, ' ').trim().slice(0, 80) || t('dialog.export.newMapTitle');
      dispatch({ type: 'ADD_MAP', map: createMapFromOutline(title, items, { theme: 'classic', structure: 'balanced' }) });
    } else {
      dispatch({ type: 'PASTE_OUTLINE', items });
    }
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title={t('dialog.export.title')} description={t('dialog.export.body')}
      Portal={Portal} width={700} closeLabel={t('common.close')}>
      <div className="mm-export-grid">
        <section className="mm-export-card">
          <div className="mm-export-head">
            <span className="mm-export-icon"><Icon name="file" size={19} /></span>
            <div>
              <h3>{t('dialog.export.jsonTitle')}</h3>
              <p>{t('dialog.export.jsonHint')}</p>
            </div>
          </div>
          <div className="mm-export-actions">
            <Button variant="primary" icon="download" onClick={exportJson}>{t('dialog.export.downloadJson')}</Button>
            <Button variant="soft" icon="download" onClick={exportLibrary}>{t('dialog.export.downloadLibrary')}</Button>
          </div>
          <p className="mm-field-hint">{t('dialog.export.mapCount', { count: mapCount })}</p>
        </section>
        <section className="mm-export-card">
          <div className="mm-export-head">
            <span className="mm-export-icon"><Icon name="note" size={19} /></span>
            <div>
              <h3>{t('dialog.export.markdownTitle')}</h3>
              <p>{t('dialog.export.markdownHint')}</p>
            </div>
          </div>
          <div className="mm-export-actions">
            <Button variant="primary" icon="copy" onClick={copyMarkdown}>{t('dialog.export.copyMarkdown')}</Button>
            <Button variant="soft" icon="download" onClick={exportMarkdown}>{t('dialog.export.downloadMarkdown')}</Button>
          </div>
          <p className="mm-field-hint">{t('dialog.export.markdownMapOnly')}</p>
        </section>
      </div>

      <section className="mm-file-import">
        <div className="mm-section-head">
          <div>
            <h3>{t('dialog.export.importFileTitle')}</h3>
            <p>{t('dialog.export.importFileHint')}</p>
          </div>
        </div>
        <div className="mm-file-import-row">
          <Button variant="primary" icon="folder" disabled={importing} onClick={() => { void pickAndImport(); }}>
            {importing ? t('dialog.export.importing') : t('dialog.export.importFileButton')}
          </Button>
        </div>
        <p className="mm-field-hint">
          {workspaceDir
            ? t('dialog.export.workspaceHint', { dir: workspaceDir })
            : t('dialog.export.noWorkspaceHint')}
        </p>
        <p className="mm-field-hint">{t('dialog.export.singleFileHint')}</p>
        {pathError ? <p className="mm-error" role="alert"><Icon name="warning" size={14} /> {pathError}</p> : null}
      </section>

      <section className="mm-outline-import">
        <div className="mm-section-head">
          <div>
            <h3>{t('dialog.export.outlineTitle')}</h3>
            <p>{t('dialog.export.outlineHint')}</p>
          </div>
        </div>
        <textarea
          className="mm-field mm-field-multiline mm-outline-field"
          rows={6}
          value={outline}
          aria-label={t('dialog.export.outlineTitle')}
          placeholder={t('dialog.export.outlinePlaceholder')}
          spellCheck={false}
          onChange={event => { setOutline(event.target.value); setError(''); }}
        />
        {error ? <p className="mm-error" role="alert"><Icon name="warning" size={14} /> {error}</p> : null}
        <div className="mm-export-actions">
          <Button variant="soft" icon="child" disabled={!outline.trim() || !selectedTopic} onClick={() => importOutline('add')}>{t('dialog.export.addUnder')}</Button>
          <Button variant="primary" icon="template" disabled={!outline.trim()} onClick={() => importOutline('new')}>{t('dialog.export.asNew')}</Button>
        </div>
        {!selectedTopic ? <p className="mm-field-hint">{t('dialog.export.selectTopicHint')}</p> : null}
      </section>
    </Dialog>
  );
}

export function OpenMapPopover({ open, onClose, t, workspaceDir, onOpenPath }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listFailed, setListFailed] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [pathError, setPathError] = useState('');
  const [opening, setOpening] = useState('');
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setPathError('');
    setOpening('');
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose?.();
    };
    document.addEventListener('keydown', onKeyDown, true);
    const timer = window.setTimeout(() => panelRef.current?.focus?.({ preventScroll: true }), 20);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    if (!workspaceDir) {
      setFiles([]);
      setLoading(false);
      setListFailed(false);
      return undefined;
    }
    setLoading(true);
    setListFailed(false);
    mindmapFileApi.list(workspaceDir).then(result => {
      if (cancelled) return;
      setFiles(Array.isArray(result?.files) ? result.files : []);
      setLoading(false);
    }).catch(() => {
      if (cancelled) return;
      setFiles([]);
      setLoading(false);
      setListFailed(true);
    });
    return () => { cancelled = true; };
  }, [open, workspaceDir, reloadTick]);

  if (!open) return null;

  const openPath = async rawPath => {
    const input = String(rawPath ?? '').trim();
    if (!input) {
      setPathError(t('fileError.pathRequired'));
      return;
    }
    setPathError('');
    setOpening(input);
    try {
      await onOpenPath?.(input);
      onClose();
    } catch (reason) {
      setPathError(reason instanceof Error ? reason.message : t('notice.importFileFailed'));
    } finally {
      setOpening('');
    }
  };

  const fileRow = file => (
    <button
      key={file.path}
      type="button"
      role="listitem"
      className="mm-open-row"
      disabled={!!opening}
      onClick={() => { void openPath(file.path); }}
    >
      <span className="mm-open-icon" aria-hidden="true"><Icon name="file" size={16} /></span>
      <span className="mm-open-main">
        <span className="mm-open-titlerow">
          <span className="mm-open-title">{file.title || file.name}</span>
          <span className="mm-open-time">{formatEditedTime(file.mtimeMs)}</span>
        </span>
        <span className="mm-open-path" title={file.path}>{file.path}</span>
      </span>
    </button>
  );

  return (
    <>
      <button type="button" className="mm-open-backdrop" aria-label={t('common.close')} onClick={onClose} />
      <div ref={panelRef} className="mm-open-popover" role="dialog" aria-label={t('dialog.open.title')} tabIndex={-1}>
        <header className="mm-open-head">
          <h2>{t('dialog.open.title')}</h2>
          <IconButton icon="close" label={t('common.close')} size={16} onClick={onClose} />
        </header>

        {pathError ? <p className="mm-error" role="alert"><Icon name="warning" size={14} /> {pathError}</p> : null}

        {loading ? (
          <p className="mm-open-note">{t('dialog.open.loading')}</p>
        ) : listFailed ? (
          <p className="mm-error" role="alert">
            <Icon name="warning" size={14} /> {t('dialog.open.loadFailed')}
            <Button variant="ghost" size="sm" icon="undo" onClick={() => setReloadTick(value => value + 1)}>{t('dialog.open.retry')}</Button>
          </p>
        ) : files.length === 0 ? (
          <p className="mm-open-note">{t('dialog.open.empty')}</p>
        ) : (
          <div className="mm-open-list" role="list">{files.map(fileRow)}</div>
        )}
      </div>
    </>
  );
}

export function ShortcutsDialog({ open, onClose, t, Portal }) {
  const mac = useMemo(() => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform), []);
  const mod = mac ? '⌘' : 'Ctrl';
  const alt = mac ? '⌥' : 'Alt';
  const groups = [
    {
      title: 'dialog.shortcuts.topics',
      rows: [
        [['Tab', 'Insert'], 'shortcut.addChild'],
        [['Enter'], 'shortcut.addSibling'],
        [['Shift', 'Enter'], 'shortcut.addSiblingAbove'],
        [['F2', 'Space'], 'shortcut.edit'],
        [[mod, 'Shift', 'N'], 'shortcut.editNote'],
        [['Delete'], 'shortcut.remove'],
        [[mod, 'D'], 'shortcut.duplicate'],
        [[mod, '/'], 'shortcut.toggleFold'],
      ],
    },
    {
      title: 'dialog.shortcuts.navigate',
      rows: [
        [['↑'], 'shortcut.selectUp'],
        [['↓'], 'shortcut.selectDown'],
        [['←'], 'shortcut.selectLeft'],
        [['→'], 'shortcut.selectRight'],
        [['Shift', 'Arrows'], 'shortcut.extendSelection'],
      ],
    },
    {
      title: 'dialog.shortcuts.arrange',
      rows: [
        [[alt, '↑'], 'shortcut.moveUp'],
        [[alt, '↓'], 'shortcut.moveDown'],
        [[alt, '←'], 'shortcut.levelLeft'],
        [[alt, '→'], 'shortcut.levelRight'],
      ],
    },
    {
      title: 'dialog.shortcuts.editing',
      rows: [
        [['Enter'], 'shortcut.finish'],
        [['Tab'], 'shortcut.saveAndChild'],
        [['Shift', 'Enter'], 'shortcut.newline'],
        [['Esc'], 'shortcut.cancel'],
      ],
    },
    {
      title: 'dialog.shortcuts.document',
      rows: [
        [[mod, 'Z'], 'shortcut.undo'],
        [[mod, 'Shift', 'Z'], 'shortcut.redo'],
        [[mod, 'Y'], 'shortcut.redo'],
        [[mod, 'C'], 'shortcut.copy'],
        [[mod, 'X'], 'shortcut.cut'],
        [[mod, 'V'], 'shortcut.paste'],
        [['F'], 'shortcut.fit'],
        [['?'], 'shortcut.help'],
      ],
    },
  ];
  return (
    <Dialog open={open} onClose={onClose} title={t('dialog.shortcuts.title')} description={t('dialog.shortcuts.body')}
      Portal={Portal} width={760} closeLabel={t('common.close')}>
      <div className="mm-shortcuts-grid">
        {groups.map(group => (
          <section key={group.title} className="mm-shortcut-group">
            <h3>{t(group.title)}</h3>
            {group.rows.map(([keys, label]) => (
              <div key={`${label}:${keys.join('+')}`} className="mm-shortcut-row">
                <span className="mm-shortcut-keys">{keys.map(key => <Kbd key={key}>{key}</Kbd>)}</span>
                <span>{t(label)}</span>
              </div>
            ))}
          </section>
        ))}
      </div>
      <p className="mm-dialog-note"><Icon name="info" size={14} /> {t('dialog.shortcuts.note')}</p>
    </Dialog>
  );
}

export function ConfirmDialog({ open, title, body, confirmLabel, cancelLabel, onConfirm, onClose, t, Portal }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      Portal={Portal}
      width={430}
      closeLabel={t('common.close')}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>{cancelLabel ?? t('common.cancel')}</Button>
          <Button variant="danger-solid" icon="trash" onClick={onConfirm}>{confirmLabel ?? t('common.delete')}</Button>
        </>
      )}
    >
      <p className="mm-confirm-body">{body}</p>
    </Dialog>
  );
}
