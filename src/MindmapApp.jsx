import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Canvas } from './Canvas.jsx';
import { Inspector } from './Inspector.jsx';
import { LibraryPanel } from './LibraryPanel.jsx';
import { ConfirmDialog, ExportDialog, ShortcutsDialog, TemplateDialog } from './Dialogs.jsx';
import {
  createInitialState, currentMapOf, normalizeImportedMaps, readStoredLibrary, reducer, stateForLibrary, STORAGE_KEY,
} from './state.js';
import { createTemplate } from './templates.js';
import { WorkspaceFileSync, fileErrorText } from './fileSync.js';
import { mindmapFileApi } from './fileClient.js';
import { measureMap } from './measure.js';
import { MINDMAP_CSS } from './styles.js';
import { Icon, MindmapGlyph } from './icons.jsx';
import { Button, DraftField, IconButton, Toast, cx } from './ui.jsx';

function useWindowWidth() {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1440 : window.innerWidth));
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return width;
}

function loadSavedState(t) {
  const stored = readStoredLibrary();
  if (stored.library) return stateForLibrary(stored.library);
  return createInitialState(t, { failed: stored.failed });
}

export function MindmapApp({ t, Portal, workspaceDir = null, sessionId = null }) {
  const [state, dispatch] = useReducer(reducer, t, loadSavedState);
  const map = currentMapOf(state);
  // Viewport and file metadata are copied onto the map object without changing
  // its geometry. Keeping those changes out of this memo stops layout effects
  // (notably the selected-topic reveal) from firing on every viewport save.
  const measured = useMemo(
    () => measureMap(map),
    [map.id, map.rootId, map.structure, map.nodes, map.boundaries],
  );
  const [fileStates, setFileStates] = useState({});
  const tRef = useRef(t);
  const libraryRef = useRef(state.library);
  const dispatchRef = useRef(dispatch);
  tRef.current = t;
  libraryRef.current = state.library;
  dispatchRef.current = dispatch;
  const fileSyncRef = useRef(null);
  if (fileSyncRef.current === null) {
    fileSyncRef.current = new WorkspaceFileSync({
      api: mindmapFileApi,
      getTranslate: () => tRef.current,
      getLibrary: () => libraryRef.current,
      getMap: id => libraryRef.current?.maps.find(item => item.id === id),
      onAttachFile: (mapId, file) => {
        const current = libraryRef.current;
        const target = current?.maps?.find(item => item.id === mapId);
        if (!target) return;
        // Persist the binding immediately as well as dispatching it: a create
        // or write can finish after React has unmounted this panel, and the
        // next mount must find the path instead of creating a duplicate file.
        const nextLibrary = {
          ...current,
          maps: current.maps.map(item => item.id === mapId ? { ...item, file: { ...file } } : item),
        };
        let storage;
        try {
          storage = globalThis.localStorage;
        } catch {
          storage = undefined;
        }
        try {
          storage?.setItem(STORAGE_KEY, JSON.stringify(nextLibrary));
        } catch {
          // The normal cache effect reports storage failures while mounted.
        }
        dispatchRef.current({ type: 'ATTACH_FILE', mapId, file });
      },
      onHydrateMap: (mapId, content, file) => dispatchRef.current({ type: 'HYDRATE_MAP', mapId, content, file }),
      onStatus: (mapId, status) => setFileStates(previous => {
        const current = previous[mapId];
        if (current && current.state === status.state && current.path === status.path
          && current.message === status.message && current.mtimeMs === status.mtimeMs) return previous;
        return { ...previous, [mapId]: status };
      }),
      onNotice: notice => dispatchRef.current({
        type: 'NOTICE', key: notice.key, params: notice.params, tone: notice.tone ?? 'error',
      }),
    });
  }
  const width = useWindowWidth();
  // Below this width, keeping both side panels open would shrink the welcome
  // map below a comfortable reading size. The inspector stays one click away.
  const compact = width < 2000;
  const narrow = width < 1180;
  const mobile = width < 840;
  const wasNarrow = useRef(narrow);
  const wasMobile = useRef(mobile);
  const wasCompact = useRef(compact);
  const saveWarned = useRef({ error: false, unavailable: false });
  const [libraryOpen, setLibraryOpen] = useState(!mobile);
  const [inspectorOpen, setInspectorOpen] = useState(!compact);
  const [inspectorTab, setInspectorTab] = useState('topic');
  const [noteFocusTick, setNoteFocusTick] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [saveStatus, setSaveStatus] = useState('saved');
  const PortalView = Portal ?? React.Fragment;

  // Keep overlays sensible when the window crosses a breakpoint.
  useEffect(() => {
    if (wasNarrow.current !== narrow) {
      wasNarrow.current = narrow;
      setInspectorOpen(!narrow && !compact);
      if (narrow) setLibraryOpen(!mobile);
    }
    if (wasMobile.current !== mobile) {
      wasMobile.current = mobile;
      if (!narrow) setLibraryOpen(true);
    }
  }, [narrow, mobile, compact]);

  // A compact window starts with only the library open, leaving the map more room.
  useEffect(() => {
    if (wasCompact.current !== compact) {
      wasCompact.current = compact;
      setInspectorOpen(!compact);
      if (compact) setLibraryOpen(!mobile);
    }
  }, [compact, mobile]);

  // Debounced local persistence. The library is the only thing written.
  useEffect(() => {
    let target;
    try {
      target = globalThis.localStorage;
    } catch {
      target = undefined;
    }
    if (!target) {
      setSaveStatus('unavailable');
      if (!saveWarned.current.unavailable) {
        saveWarned.current.unavailable = true;
        dispatch({ type: 'NOTICE', key: 'notice.saveUnavailable', tone: 'error' });
      }
      return undefined;
    }
    saveWarned.current.unavailable = false;
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      try {
        target.setItem(STORAGE_KEY, JSON.stringify(state.library));
        setSaveStatus('saved');
        saveWarned.current.error = false;
      } catch {
        setSaveStatus('error');
        if (!saveWarned.current.error) {
          saveWarned.current.error = true;
          dispatch({ type: 'NOTICE', key: 'notice.saveFailed', tone: 'error' });
        }
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [state.library]);

  useEffect(() => {
    if (!state.notice) return undefined;
    const timer = window.setTimeout(() => dispatch({ type: 'CLEAR_NOTICE', id: state.notice.id }), 4200);
    return () => window.clearTimeout(timer);
  }, [state.notice]);

  // React may unmount the panel before its debounced local-storage write fires.
  // Keep a final synchronous cache snapshot before the component goes away.
  useEffect(() => () => {
    let target;
    try {
      target = globalThis.localStorage;
    } catch {
      target = undefined;
    }
    try {
      target?.setItem(STORAGE_KEY, JSON.stringify(libraryRef.current));
    } catch {
      // The disk sync has its own visible failure path; a cache failure here
      // cannot be shown after unmount.
    }
  }, []);

  // Disk hydration/creation and debounced auto-save run only after a workspace
  // directory (or an already-bound file path) is known.
  useEffect(() => {
    fileSyncRef.current?.update(state.library, workspaceDir);
  }, [state.library, workspaceDir]);

  // Flush instead of permanently closing: React StrictMode may run this
  // cleanup between two mounts of the same effect in development.
  useEffect(() => () => { fileSyncRef.current?.flush(); }, []);

  const closeLibrary = useCallback(() => setLibraryOpen(false), []);
  const closeInspector = useCallback(() => setInspectorOpen(false), []);

  const selectMap = id => {
    dispatch({ type: 'SWITCH_MAP', id });
    setInspectorTab('topic');
    setNoteFocusTick(0);
    if (mobile) setLibraryOpen(false);
  };

  const openNote = useCallback(id => {
    dispatch({ type: 'SELECT', kind: 'topic', id });
    setInspectorTab('topic');
    setInspectorOpen(true);
    if (narrow) setLibraryOpen(false);
    setNoteFocusTick(value => value + 1);
  }, [narrow]);

  const openExport = useCallback(() => setDialog('export'), []);
  const openHelp = useCallback(() => setDialog('shortcuts'), []);
  const openTemplates = useCallback(() => setDialog('templates'), []);
  const closeDialog = useCallback(() => setDialog(null), []);

  const importMapPath = async rawPath => {
    const input = String(rawPath ?? '').trim();
    if (!input) throw new Error(t('fileError.pathRequired'));
    let read;
    try {
      read = await mindmapFileApi.read(input, workspaceDir);
    } catch (error) {
      throw new Error(fileErrorText(error, t));
    }
    let parsed;
    try {
      parsed = JSON.parse(read.text);
    } catch {
      throw new Error(t('fileError.invalidMap'));
    }
    const prepared = normalizeImportedMaps(parsed);
    if (!prepared.maps.length) throw new Error(t('fileError.invalidMap'));
    const isLibrary = Array.isArray(parsed?.maps);
    const isSingle = !isLibrary && (
      (parsed?.nodes && typeof parsed.nodes === 'object' && typeof parsed.rootId === 'string')
      || (parsed?.map && typeof parsed.map === 'object' && parsed.map.nodes && typeof parsed.map.rootId === 'string')
    );
    if (isSingle && prepared.maps.length === 1 && prepared.skipped === 0) {
      dispatch({ type: 'IMPORT_FILE_MAP', map: prepared.maps[0], path: read.path, mtimeMs: read.mtimeMs });
      setInspectorTab('topic');
      setNoteFocusTick(0);
      if (mobile) setLibraryOpen(false);
      return { keptPath: true, count: 1, path: read.path };
    }
    dispatch({ type: 'IMPORT_MAPS', maps: prepared.maps, skipped: prepared.skipped });
    setInspectorTab('topic');
    setNoteFocusTick(0);
    if (mobile) setLibraryOpen(false);
    return { keptPath: false, count: prepared.maps.length, path: null };
  };

  const pickTemplate = templateId => {
    const nextMap = createTemplate(templateId, t);
    dispatch({ type: 'ADD_MAP', map: nextMap });
    setDialog(null);
    setInspectorTab('topic');
    setNoteFocusTick(0);
    if (mobile) setLibraryOpen(false);
  };

  const toggleLibrary = () => {
    setLibraryOpen(value => {
      const next = !value;
      if (next && mobile) setInspectorOpen(false);
      return next;
    });
  };

  const toggleInspector = () => {
    setInspectorOpen(value => {
      const next = !value;
      if (next && narrow) setLibraryOpen(false);
      return next;
    });
  };

  const requestDeleteMap = id => {
    if (state.library.maps.length <= 1) {
      dispatch({ type: 'NOTICE', key: 'notice.lastMap', tone: 'info' });
      return;
    }
    const target = state.library.maps.find(item => item.id === id);
    if (!target) return;
    setConfirm({
      kind: 'map',
      id,
      title: target.title || t('app.untitled'),
      filePath: target.file?.path ?? null,
    });
  };
  const confirmAction = () => {
    if (confirm?.kind === 'map') {
      const deletingCurrent = confirm.id === state.library.currentMapId;
      dispatch({ type: 'DELETE_MAP', id: confirm.id });
      setConfirm(null);
      setInspectorTab('topic');
      window.requestAnimationFrame(() => {
        const app = document.querySelector('.mm-app');
        const target = deletingCurrent
          ? app?.querySelector('.mm-surface')
          : app?.querySelector('.mm-library .mm-map-open[aria-current="page"]')
            ?? app?.querySelector('.mm-library .mm-new-map')
            ?? app?.querySelector('.mm-surface');
        target?.focus?.({ preventScroll: true });
      });
    }
  };

  const backdropVisible = (narrow && inspectorOpen) || (mobile && libraryOpen);
  const noticeMessage = state.notice ? t(state.notice.key, state.notice.params) : '';
  const currentTitle = map.title || '';
  const fileInfo = fileStates[map.id];
  const boundFilePath = fileInfo?.path || map.file?.path || '';
  const showFileStatus = !!workspaceDir || !!map.file?.path || (!!fileInfo && fileInfo.state !== 'local');
  let fileState = fileInfo?.state ?? (map.file?.path ? 'loading' : (workspaceDir ? 'saving' : 'local'));
  if (fileState === 'local' && workspaceDir) fileState = 'saving';
  const fileMessage = t(`fileState.${fileState}`);
  const fileReason = fileInfo?.state === 'error' || fileInfo?.state === 'missing'
    ? (fileInfo.message ? `: ${fileInfo.message}` : '')
    : '';
  const fileTooltip = [boundFilePath, `${fileMessage}${fileReason}`].filter(Boolean).join('\n');
  const saveError = showFileStatus
    ? fileState === 'error' || fileState === 'missing'
    : saveStatus === 'error' || saveStatus === 'unavailable';
  const saveBusy = showFileStatus
    ? fileState === 'loading' || fileState === 'saving'
    : saveStatus === 'saving';
  const saveText = showFileStatus ? fileMessage : t(`topbar.save.${saveStatus}`);
  const saveTitle = showFileStatus ? fileTooltip : t(`topbar.save.${saveStatus}`);
  const inspectorFileStatus = {
    state: fileInfo?.state ?? (map.file?.path ? 'loading' : (workspaceDir ? 'saving' : 'local')),
    path: boundFilePath || null,
    ...(fileInfo?.message ? { message: fileInfo.message } : {}),
  };
  if (inspectorFileStatus.state === 'local' && workspaceDir) inspectorFileStatus.state = 'saving';

  return (
    <div className={cx('mm-app', narrow && 'is-narrow', mobile && 'is-mobile')} data-mm-app>
      <style>{MINDMAP_CSS}</style>
      <header className="mm-topbar">
        <div className="mm-brand">
          <span className="mm-brand-mark" aria-hidden="true"><MindmapGlyph size={20} /></span>
          <span className="mm-brand-name">mindmap</span>
        </div>
        <div className="mm-topbar-title">
          <DraftField
            key={map.id}
            id="mm-topbar-title"
            className="mm-title-field"
            value={currentTitle}
            label={t('topbar.titleLabel')}
            placeholder={t('app.untitled')}
            onCommit={title => dispatch({ type: 'SET_MAP_TITLE', title })}
          />
          <span
            className={cx('mm-save-state', saveError && 'is-error', saveBusy && 'is-saving')}
            title={saveTitle}
            role={saveError ? 'alert' : 'status'}
            aria-live={saveError ? 'assertive' : 'polite'}
            aria-atomic="true"
            aria-label={saveText}
          >
            <span className="mm-save-dot" />
            <span className="mm-save-text">{saveText}</span>
          </span>
        </div>
        <div className="mm-topbar-actions">
          <IconButton icon="panelLeft" label={libraryOpen ? t('topbar.libraryHide') : t('topbar.libraryShow')} active={libraryOpen} onClick={toggleLibrary} />
          <IconButton icon="undo" label={t('topbar.undo')} disabled={!state.undo.length} onClick={() => dispatch({ type: 'UNDO' })} />
          <IconButton icon="redo" label={t('topbar.redo')} disabled={!state.redo.length} onClick={() => dispatch({ type: 'REDO' })} />
          <span className="mm-topbar-divider" aria-hidden="true" />
          <Button variant="soft" size="sm" icon="export" onClick={openExport} className="mm-export-trigger">{t('topbar.export')}</Button>
          <IconButton icon="help" label={t('topbar.help')} onClick={openHelp} />
          <IconButton icon="panelRight" label={inspectorOpen ? t('topbar.inspectorHide') : t('topbar.inspectorShow')} active={inspectorOpen} onClick={toggleInspector} />
        </div>
      </header>

      <div className="mm-workspace">
        {libraryOpen ? (
          <LibraryPanel
            maps={state.library.maps}
            currentMapId={state.library.currentMapId}
            t={t}
            onNew={openTemplates}
            onOpenExport={openExport}
            onOpenHelp={openHelp}
            onRequestDelete={requestDeleteMap}
            onDuplicate={id => { dispatch({ type: 'DUPLICATE_MAP', id, copySuffix: t('copySuffix') }); if (mobile) setLibraryOpen(false); }}
            onClose={closeLibrary}
            onSelect={selectMap}
            storageLabel={saveText}
            storageError={saveError}
            storageBusy={saveBusy}
            storageTitle={saveTitle}
            storageHint={showFileStatus
              ? t(boundFilePath ? 'library.storedFileHint' : 'library.storedWorkspaceHint')
              : t('library.storedHint')}
          />
        ) : null}

        <main className="mm-center">
          <Canvas
            key={map.id}
            map={map}
            state={state}
            dispatch={dispatch}
            t={t}
            onOpenNote={openNote}
            onOpenHelp={openHelp}
          />
        </main>

        {inspectorOpen ? (
          <Inspector
            map={map}
            measured={measured}
            state={state}
            dispatch={dispatch}
            t={t}
            tab={inspectorTab}
            onTab={setInspectorTab}
            onClose={closeInspector}
            noteFocusTick={noteFocusTick}
            onNoteFocusHandled={() => setNoteFocusTick(0)}
            onOpenExport={openExport}
            fileStatus={inspectorFileStatus}
            workspaceDir={workspaceDir}
          />
        ) : null}

        {backdropVisible ? (
          <button
            type="button"
            className="mm-backdrop"
            aria-label={t('common.close')}
            onClick={() => {
              if (narrow && inspectorOpen) setInspectorOpen(false);
              if (mobile && libraryOpen) setLibraryOpen(false);
            }}
          />
        ) : null}
      </div>

      <TemplateDialog open={dialog === 'templates'} onClose={closeDialog} onPick={pickTemplate} t={t} Portal={PortalView} />
      <ExportDialog
        open={dialog === 'export'}
        onClose={closeDialog}
        map={map}
        mapCount={state.library.maps.length}
        state={state}
        dispatch={dispatch}
        t={t}
        workspaceDir={workspaceDir}
        onImportPath={importMapPath}
        Portal={PortalView}
      />
      <ShortcutsDialog open={dialog === 'shortcuts'} onClose={closeDialog} t={t} Portal={PortalView} />
      <ConfirmDialog
        open={!!confirm}
        title={t('library.deleteConfirmTitle')}
        body={confirm ? t(confirm.filePath ? 'library.deleteConfirmFileBody' : 'library.deleteConfirmBody', { title: confirm.title }) : ''}
        confirmLabel={t('library.deleteConfirmAction')}
        cancelLabel={t('common.cancel')}
        onConfirm={confirmAction}
        onClose={() => setConfirm(null)}
        t={t}
        Portal={PortalView}
      />
      <Toast
        notice={state.notice}
        message={noticeMessage}
        onDismiss={() => dispatch({ type: 'CLEAR_NOTICE' })}
        Portal={PortalView}
        dismissLabel={t('common.dismiss')}
      />
    </div>
  );
}
