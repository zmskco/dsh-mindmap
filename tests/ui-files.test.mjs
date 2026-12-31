import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { addChild, createMap } from '../src/model.js';
import { createMindmapFileHandler } from '../src/host-files.js';
import { STORAGE_KEY, snapshotForDisk } from '../src/state.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function translateWith(dicts, ns) {
  return (key, params) => {
    let template = dicts.en?.[key] ?? key;
    if (params) template = template.replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match);
    return template;
  };
}

function rect(width, height) {
  return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON() { return this; } };
}

async function waitUntil(check, message, timeout = 5000) {
  const started = Date.now();
  for (;;) {
    let result;
    await act(async () => {
      result = await check();
      if (!result) await sleep(25);
    });
    if (result) return result;
    if (Date.now() - started > timeout) throw new Error(`timed out waiting for ${message}`);
  }
}

test('workspace files: new maps save under the session directory and imported single maps edit in place across reloads', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-ui-workspace-'));
  const externalDir = await mkdtemp(path.join(tmpdir(), 'dsh-mindmap-ui-external-'));
  const client = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  const dom = new JSDOM('<!doctype html><html><body><div id="host"></div></body></html>', {
    url: 'http://localhost:3000/',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const globals = {
    window, document: window.document, HTMLElement: window.HTMLElement, Element: window.Element,
    Node: window.Node, SVGElement: window.SVGElement, localStorage: window.localStorage,
    AbortController: window.AbortController, AbortSignal: window.AbortSignal,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  };
  const savedGlobals = {};
  for (const [key, value] of Object.entries(globals)) {
    savedGlobals[key] = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  savedGlobals.ResizeObserver = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  const originalFetch = globalThis.fetch;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.innerWidth = 2200;
  window.innerHeight = 1100;
  window.HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect() {
    const surface = this.classList?.contains('mm-surface');
    return rect(surface ? 1020 : 160, surface ? 730 : 44);
  };

  let root;
  let thrown = null;
  try {
    window.localStorage.clear();
    let definition = null;
    window.__ModuleLoader__ = { load(def) { definition = def; } };
    new Function('window', client)(window);
    const { createRoot } = await import('react-dom/client');
    assert.equal(definition.id, '@zmskco/dsh-mindmap');
    const plugin = definition.factory(createRequire(import.meta.url));

    let dicts = null;
    const registrations = [];
    plugin.apply({
      effect(fn) { return fn(); },
      locale: {
        register(ns, value) { dicts = value; return () => {}; },
        bind(ns) { return translateWith(dicts, ns); },
      },
      slots: {
        inject(name, callback) { callback(); return () => {}; },
        register(options, component) { registrations.push({ options, component }); return () => {}; },
      },
    });
    const main = registrations.find(entry => entry.options.name === 'main');
    const t = translateWith(dicts, 'mindmap');
    const host = window.document.getElementById('host');
    let pickedFile = null;
    const handler = createMindmapFileHandler({
      maxRequestBytes: 1024 * 1024,
      maxFileBytes: 1024 * 1024,
      pickFile: async () => pickedFile,
    });
    const calls = [];
    globalThis.fetch = async (input, init = {}) => {
      const url = typeof input === 'string' ? input : input.url;
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
      calls.push({ action: body?.action, path: body?.path, workspaceDir: body?.workspaceDir });
      return handler(new Request(new URL(url, window.location.href), init));
    };
    const sessions = {
      ids: ['ui-session'],
      byId: {
        'ui-session': {
          id: 'ui-session',
          displayTitle: 'Workspace UI test',
          cwd: workspace,
          projectionValues: { workingDirectory: workspace },
          retainedBy: { mainView: 1 },
          running: false,
        },
      },
      phase: 'ready',
      projectionsBySession: {},
    };
    const workspaces = {
      items: [], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
    };
    const Portal = ({ children }) => React.createElement(React.Fragment, null, children);
    async function mount() {
      const created = createRoot(host);
      await act(async () => {
        created.render(React.createElement(main.component, {
          t,
          useDocumentPortal: () => Portal,
          useSessions: selector => selector(sessions),
          useWorkspaces: selector => selector(workspaces),
        }));
        await sleep(40);
      });
      return created;
    }
    const saveText = () => host.querySelector('.mm-save-state')?.textContent.trim();
    const storedLibrary = () => {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    };
    const setValue = (element, value) => {
      const prototype = element instanceof window.HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
      element.dispatchEvent(new window.Event('input', { bubbles: true }));
    };
    const startChildEdit = async text => {
      const surface = host.querySelector('.mm-surface');
      await act(async () => {
        surface.focus();
        surface.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      });
      const editor = host.querySelector('.mm-inline-editor');
      assert.ok(editor, 'Tab opens the inline editor for a new child');
      await act(async () => {
        setValue(editor, text);
        editor.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        await sleep(20);
      });
      assert.equal(host.querySelector('.mm-inline-editor'), null);
    };
    const diskHasNode = async (file, text) => {
      try {
        const map = JSON.parse(await readFile(file, 'utf8'));
        return Object.values(map.nodes).some(node => node.text === text);
      } catch {
        return false;
      }
    };
    const fileNames = async () => (await readdir(path.join(workspace, 'mindmaps'))).filter(name => name.endsWith('.mindmap.json'));

    root = await mount();
    const welcomeFile = await waitUntil(async () => {
      const files = await readdir(path.join(workspace, 'mindmaps')).catch(() => []);
      return files.find(name => name.endsWith('.mindmap.json'));
    }, 'the welcome map to be created in the workspace').then(name => path.join(workspace, 'mindmaps', name));
    await waitUntil(() => saveText() === t('fileState.saved'), 'the top bar to report the file as saved');
    const openMapTrigger = host.querySelector('.mm-topbar-actions .mm-open-map');
    assert.ok(openMapTrigger, 'the header offers Open map');
    await act(async () => { openMapTrigger.click(); });
    const workspaceRow = await waitUntil(() => [...host.querySelectorAll('.mm-open-popover .mm-open-row')]
      .find(row => row.querySelector('.mm-open-path')?.textContent === welcomeFile), 'the workspace map file to appear in the recent list');
    assert.match(workspaceRow.querySelector('.mm-open-title')?.textContent ?? '', /Welcome to mindmap/);
    assert.match(workspaceRow.querySelector('.mm-open-path')?.textContent ?? '', /\.mindmap\.json$/);
    assert.match(workspaceRow.querySelector('.mm-open-time')?.textContent ?? '', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    await act(async () => {
      host.querySelector('.mm-open-head .mm-icon-btn').click();
      await sleep(20);
    });
    assert.equal(host.querySelector('.mm-open-popover'), null);
    const welcomeDisk = JSON.parse(await readFile(welcomeFile, 'utf8'));
    assert.equal(welcomeDisk.title, 'Welcome to mindmap');
    assert.equal(welcomeDisk.file, undefined, 'disk files do not carry the local path');
    assert.equal(welcomeDisk.view, undefined, 'disk files do not carry the local viewport');
    await waitUntil(() => storedLibrary()?.maps?.[0]?.file?.path === welcomeFile, 'file metadata in the local cache');

    await startChildEdit('Saved from workspace UI');
    assert.equal(saveText(), t('fileState.saving'), 'an edit shows saving before the debounce expires');
    await waitUntil(() => diskHasNode(welcomeFile, 'Saved from workspace UI'), 'the workspace file to receive the edit');
    await waitUntil(() => saveText() === t('fileState.saved'), 'the edit to report as saved');
    assert.equal(storedLibrary().maps[0].file.path, welcomeFile);

    // A viewport-only change is cached with the map but must never be written to the file.
    await waitUntil(() => storedLibrary()?.maps?.[0]?.view, 'the initial viewport to be cached');
    const writesBeforeView = calls.filter(call => call.action === 'write').length;
    const viewBefore = storedLibrary().maps[0].view;
    await act(async () => {
      const surface = host.querySelector('.mm-surface');
      surface.dispatchEvent(new window.WheelEvent('wheel', {
        bubbles: true, cancelable: true, ctrlKey: true, deltaY: -120, clientX: 300, clientY: 260,
      }));
    });
    await waitUntil(() => {
      const view = storedLibrary()?.maps?.[0]?.view;
      return view && (view.x !== viewBefore.x || view.y !== viewBefore.y || view.zoom !== viewBefore.zoom);
    }, 'the viewport zoom to be cached');
    await act(async () => { await sleep(650); });
    assert.equal(calls.filter(call => call.action === 'write').length, writesBeforeView, 'viewport changes do not write the map');

    // After a pan settles, persisting the viewport must not trigger a reveal
    // that pulls the canvas back to the selected topic.
    const transformBeforePan = host.querySelector('.mm-world')?.style.transform;
    await act(async () => {
      const surface = host.querySelector('.mm-surface');
      surface.dispatchEvent(new window.WheelEvent('wheel', {
        bubbles: true, cancelable: true, deltaX: -900, deltaY: -550, clientX: 300, clientY: 260,
      }));
    });
    const transformAfterPan = host.querySelector('.mm-world')?.style.transform;
    assert.notEqual(transformAfterPan, transformBeforePan, 'a plain wheel drag pans the canvas');
    await act(async () => { await sleep(900); });
    assert.equal(
      host.querySelector('.mm-world')?.style.transform,
      transformAfterPan,
      'saving the viewport does not snap the canvas back to the selected topic',
    );

    const imported = createMap({ title: 'Imported plan', rootText: 'Imported root', theme: 'forest' });
    addChild(imported, imported.rootId, 'Imported branch');
    const externalFile = path.join(externalDir, 'plan.mindmap.json');
    await writeFile(externalFile, JSON.stringify({ ...imported, file: { path: 'stale' }, view: { x: 1, y: 2, zoom: 1 } }, null, 2), 'utf8');

    const openExport = [...host.querySelectorAll('.mm-topbar button')].find(button => button.textContent.includes(t('topbar.export')));
    await act(async () => { openExport.click(); });
    assert.equal(host.querySelector('.mm-file-import input'), null, 'the import dialog no longer asks for a typed path');
    const importButton = [...host.querySelectorAll('.mm-file-import button')].find(button => button.textContent.includes(t('dialog.export.importFileButton')));
    assert.ok(importButton);
    // Cancelling the system file dialog must keep the import dialog open.
    pickedFile = null;
    await act(async () => { importButton.click(); await sleep(30); });
    assert.ok(host.querySelector('.mm-dialog-backdrop'), 'cancelling the picker keeps the import dialog open');
    assert.ok(calls.some(call => call.action === 'pick' && call.workspaceDir === workspace),
      'the import button asks the Host for the system file dialog');
    assert.equal(calls.filter(call => call.action === 'read').length, 0, 'cancelling the picker reads nothing');
    // Choosing a file in the system dialog imports it through the existing path flow.
    pickedFile = externalFile;
    await act(async () => { importButton.click(); });
    await waitUntil(() => host.querySelector('.mm-dialog-backdrop') === null, 'the import dialog to close after a successful import');
    await waitUntil(() => host.querySelector('.mm-title-field')?.value === 'Imported plan', 'the imported map to become current');
    await waitUntil(() => storedLibrary()?.maps?.length === 2 && storedLibrary().maps[1].file.path === externalFile, 'the imported map to keep its disk path');
    assert.equal((await fileNames()).length, 1, 'importing a single map does not create a workspace copy');
    const mapTab = [...host.querySelectorAll('.mm-inspector-tab')].find(tab => tab.textContent === t('inspector.tabMap'));
    await act(async () => { mapTab.click(); });
    await waitUntil(() => host.querySelector('.mm-file-path')?.textContent === externalFile, 'the inspector to show the imported file path');
    await waitUntil(() => saveText() === t('fileState.saved'), 'the imported file to report as saved');

    await startChildEdit('Imported edit from DSH');
    await waitUntil(() => diskHasNode(externalFile, 'Imported edit from DSH'), 'the original disk file to receive the imported map edit');
    await waitUntil(() => saveText() === t('fileState.saved'), 'the imported map edit to report as saved');
    assert.equal((await fileNames()).length, 1, 'editing the imported map still writes only its original file');
    assert.equal(storedLibrary().maps[1].file.path, externalFile);
    await waitUntil(() => storedLibrary()?.maps?.[1]?.title === 'Imported plan', 'the edited imported state to be cached');
    await act(async () => { await sleep(200); });

    await act(async () => { root.unmount(); });
    root = null;
    // Change the original file behind the app's back; reopening must read it,
    // not overwrite it with the cached copy.
    const editedOnDisk = JSON.parse(await readFile(externalFile, 'utf8'));
    editedOnDisk.title = 'Imported plan edited on disk';
    addChild(editedOnDisk, editedOnDisk.rootId, 'External change');
    await writeFile(externalFile, JSON.stringify(editedOnDisk, null, 2), 'utf8');
    calls.length = 0;
    root = await mount();
    await waitUntil(() => host.querySelector('.mm-title-field')?.value === 'Imported plan edited on disk', 'the reopened map to hydrate from its original disk file');
    assert.ok([...host.querySelectorAll('.mm-node-text')].some(node => node.textContent === 'External change'));
    await waitUntil(() => saveText() === t('fileState.saved'), 'the reopened map to finish hydrating');
    await act(async () => { await sleep(450); });
    assert.equal(calls.filter(call => call.action === 'write' && call.path === externalFile).length, 0, 'hydration must not overwrite the disk file');
    assert.equal(JSON.parse(await readFile(externalFile, 'utf8')).title, 'Imported plan edited on disk');
    assert.equal((await fileNames()).length, 1, 'reopening bound maps creates no new files');

    await startChildEdit('After reload edit');
    await waitUntil(() => diskHasNode(externalFile, 'After reload edit'), 'the original file to receive edits after reopening');
    await waitUntil(() => saveText() === t('fileState.saved'), 'the post-reload edit to report as saved');
    const finalDisk = JSON.parse(await readFile(externalFile, 'utf8'));
    assert.equal(finalDisk.title, 'Imported plan edited on disk');
    assert.equal(finalDisk.file, undefined);
    assert.equal(finalDisk.view, undefined);
    const cached = storedLibrary();
    assert.equal(cached.maps.length, 2);
    assert.equal(cached.maps[0].file.path, welcomeFile);
    assert.equal(cached.maps[1].file.path, externalFile);
    assert.notEqual(snapshotForDisk(cached.maps[1]), snapshotForDisk(JSON.parse(JSON.stringify(editedOnDisk))));

    // Close immediately after an edit, while the auto-save debounce is still
    // pending. Unmount must flush both the disk file and the local cache.
    await startChildEdit('Typed before closing the panel');
    await act(async () => { root.unmount(); });
    root = null;
    await waitUntil(() => diskHasNode(externalFile, 'Typed before closing the panel'), 'the last edit to be flushed on unmount');
    assert.ok(storedLibrary().maps[1].nodes && Object.values(storedLibrary().maps[1].nodes)
      .some(node => node.text === 'Typed before closing the panel'), 'the final cache snapshot is written on unmount');
  } catch (error) {
    thrown = error;
  } finally {
    if (root) {
      try { await act(async () => { root.unmount(); }); } catch { /* cleanup */ }
    }
    globalThis.fetch = originalFetch;
    dom.window.close();
    for (const [key, descriptor] of Object.entries(savedGlobals)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    await rm(workspace, { recursive: true, force: true });
    await rm(externalDir, { recursive: true, force: true });
  }
  if (thrown) throw thrown;
});
