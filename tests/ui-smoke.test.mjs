import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';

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

test('the built client mounts, edits a topic, toggles auto layout and creates a map from a template', async () => {
  const client = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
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
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  window.innerWidth = 2000;
  window.innerHeight = 1000;
  window.HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect() {
    const surface = this.classList?.contains('mm-surface');
    return rect(surface ? 1020 : 160, surface ? 730 : 44);
  };

  let definition = null;
  window.__ModuleLoader__ = { load(def) { definition = def; } };
  new Function('window', client)(window);
  const { createRoot } = await import('react-dom/client');
  assert.equal(definition.id, '@zmskco/dsh-mindmap');
  const plugin = definition.factory(createRequire(import.meta.url));
  assert.ok(plugin.inject.includes('slots'));
  assert.ok(plugin.inject.includes('locale'));

  const registrations = [];
  let dicts = null;
  let namespace = null;
  const fakeCtx = {
    effect(fn) { return fn(); },
    locale: {
      register(ns, value) { namespace = ns; dicts = value; return () => {}; },
      bind(ns) { return translateWith(dicts, ns); },
    },
    slots: {
      inject(name, callback) { callback(); return () => {}; },
      register(options, component) { registrations.push({ options, component }); return () => {}; },
    },
  };
  plugin.apply(fakeCtx);
  assert.equal(namespace, 'mindmap');
  const main = registrations.find(entry => entry.options.name === 'main');
  const sidebar = registrations.find(entry => entry.options.name === 'sidebar.panellist');
  assert.equal(main.options.key, 'mindmap');
  assert.equal(sidebar.options.id, 'mindmap');
  assert.equal(sidebar.options.label(), 'mindmap');
  assert.equal(dicts.zh['panel.label'], 'mindmap');

  let root;
  let thrown = null;
  try {
    const Portal = ({ children }) => React.createElement(React.Fragment, null, children);
    const t = translateWith(dicts, 'mindmap');
    const sessions = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} };
    const workspaces = {
      items: [], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
    };
    const host = window.document.getElementById('host');
    root = createRoot(host);
    await act(async () => {
      root.render(React.createElement(main.component, {
        t,
        useDocumentPortal: () => Portal,
        useSessions: selector => selector(sessions),
        useWorkspaces: selector => selector(workspaces),
      }));
      await new Promise(resolve => window.setTimeout(resolve, 20));
    });
    await act(async () => { await new Promise(resolve => window.setTimeout(resolve, 80)); });

    const app = host.querySelector('.mm-app');
    assert.ok(app, 'the workspace mounted');
    assert.equal(host.querySelector('.mm-brand-name').textContent, 'mindmap');
    assert.equal(host.querySelector('.mm-library'), null, 'the library sidebar is removed');
    const headerNewMap = host.querySelector('.mm-topbar-actions .mm-new-map');
    const headerOpenMap = host.querySelector('.mm-topbar-actions .mm-open-map');
    const headerExport = host.querySelector('.mm-topbar-actions .mm-export-trigger');
    const headerShortcuts = host.querySelector('.mm-topbar-actions .mm-help-trigger');
    assert.ok(headerNewMap, 'New map lives in the header');
    assert.ok(headerOpenMap, 'Open map lives in the header');
    assert.ok(headerExport, 'Import & export lives in the header');
    assert.ok(
      headerNewMap.compareDocumentPosition(headerExport) & window.Node.DOCUMENT_POSITION_FOLLOWING,
      'New map sits before Import & export',
    );
    assert.ok(
      headerNewMap.compareDocumentPosition(headerOpenMap) & window.Node.DOCUMENT_POSITION_FOLLOWING
        && headerOpenMap.compareDocumentPosition(headerExport) & window.Node.DOCUMENT_POSITION_FOLLOWING,
      'Open map sits between New map and Import & export',
    );
    assert.ok(headerShortcuts.querySelector('svg'), 'the shortcuts trigger carries an icon');
    assert.equal(headerShortcuts.querySelector('.mm-btn-label')?.textContent, 'Shortcuts');
    assert.equal(host.querySelectorAll('.mm-tabs .mm-tab').length, 1, 'the current map is shown as a tab');
    assert.equal(host.querySelector('.mm-tabs .mm-tab.is-active .mm-tab-title').textContent, 'Welcome to mindmap');
    await act(async () => {
      headerOpenMap.click();
      await new Promise(resolve => window.setTimeout(resolve, 20));
    });
    assert.ok(host.querySelector('.mm-open-popover'), 'the open control floats a workspace map panel');
    assert.equal(host.querySelector('.mm-open-popover .mm-open-actions'), null,
      'the recent panel lists workspace maps without open file/folder actions');
    await act(async () => { host.querySelector('.mm-open-head .mm-icon-btn').click(); });
    assert.equal(host.querySelector('.mm-open-popover'), null);
    assert.ok(host.querySelector('.mm-inspector'));
    assert.ok(host.querySelector('.mm-surface'));
    assert.ok(host.querySelectorAll('.mm-node').length >= 10);
    assert.ok(host.querySelectorAll('.mm-callout').length >= 1, 'the seeded root callout renders');
    assert.ok([...host.querySelectorAll('.mm-callout')].some(node => node.textContent.includes('Double-click')));
    assert.equal(host.querySelectorAll('.mm-boundary-title').length, 1);
    assert.ok([...host.querySelectorAll('.mm-svg rect')].some(rect => rect.getAttribute('stroke-dasharray') === '7 6'), 'boundary frames render');
    assert.ok(host.querySelectorAll('.mm-relation-label').length >= 1);
    assert.equal(host.querySelectorAll('.mm-template-card').length, 0);

    const surface = host.querySelector('.mm-surface');
    const key = (target, options) => {
      target.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...options }));
    };
    const beforeNodes = host.querySelectorAll('.mm-node').length;
    await act(async () => {
      surface.focus();
      key(surface, { key: 'Tab' });
    });
    const editor = host.querySelector('.mm-inline-editor');
    assert.ok(editor, 'Tab opens the inline editor on a new child');
    assert.equal(host.querySelectorAll('.mm-node').length, beforeNodes + 1);
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    await act(async () => {
      setValue.call(editor, 'First branch');
      editor.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => {
      editor.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await new Promise(resolve => window.setTimeout(resolve, 30));
    });
    assert.equal(host.querySelector('.mm-inline-editor'), null);
    assert.ok([...host.querySelectorAll('.mm-node-text')].some(node => node.textContent === 'First branch'));
    assert.ok(host.querySelector('.mm-surface').contains(host.querySelector('.mm-inline-editor') ?? host.querySelector('.mm-toolbar')));

    await act(async () => {
      const currentSurface = host.querySelector('.mm-surface');
      currentSurface.focus();
      key(currentSurface, { key: 'z', ctrlKey: true });
    });
    assert.equal(host.querySelectorAll('.mm-node').length, beforeNodes + 1, 'first undo reverts the text edit');
    assert.equal([...host.querySelectorAll('.mm-node-text')].some(node => node.textContent === 'First branch'), false);
    await act(async () => {
      const currentSurface = host.querySelector('.mm-surface');
      currentSurface.focus();
      key(currentSurface, { key: 'z', ctrlKey: true });
    });
    assert.equal(host.querySelectorAll('.mm-node').length, beforeNodes, 'second undo removes the added topic');

    const nodeWithText = text => [...host.querySelectorAll('.mm-node')].find(el => el.textContent.includes(text));
    const pointerDown = (element, options = {}) => {
      element.dispatchEvent(new window.MouseEvent('pointerdown', {
        bubbles: true, cancelable: true, button: 0, clientX: 420, clientY: 360, ...options,
      }));
    };
    const pointerUp = () => {
      window.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true, clientX: 420, clientY: 360 }));
    };
    await act(async () => {
      pointerDown(nodeWithText('Tab adds a child'));
      pointerUp();
    });
    assert.equal(host.querySelector('.mm-selection-badge').textContent.trim(), 'Topic');
    await act(async () => {
      const currentSurface = host.querySelector('.mm-surface');
      currentSurface.focus();
      key(currentSurface, { key: 'n', ctrlKey: true, shiftKey: true });
      await new Promise(resolve => window.setTimeout(resolve, 30));
    });
    const noteArea = host.querySelector('.mm-inspector textarea[aria-label="Notes"]');
    assert.ok(noteArea, 'Ctrl+Shift+N opens the notes editor');
    assert.equal(window.document.activeElement, noteArea, 'the notes editor receives focus');
    await act(async () => {
      setValue.call(noteArea, '# Decision\n- ship it');
      noteArea.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    assert.ok(host.querySelector('.mm-note-preview h1'), 'the Markdown preview renders while typing');
    await act(async () => {
      noteArea.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
      await new Promise(resolve => window.setTimeout(resolve, 20));
    });
    assert.match(host.querySelector('.mm-note-preview').textContent, /Decision/);
    assert.ok(host.querySelector('.mm-note-mark'), 'a note marker appears on the topic');
    await act(async () => {
      pointerDown(nodeWithText('Enter adds a sibling'), { ctrlKey: true });
      pointerUp();
    });
    assert.match(host.querySelector('.mm-selection-badge').textContent, /Topic/);
    assert.ok(host.querySelector('.mm-multi-note'), 'the inspector reports the multi-selection');
    const summaryButton = [...host.querySelectorAll('.mm-toolbar .mm-btn')].find(button => button.textContent.includes('Summary'));
    assert.ok(summaryButton);
    const beforeSummary = host.querySelectorAll('.mm-node').length;
    await act(async () => { summaryButton.click(); });
    assert.match(host.querySelector('.mm-toast')?.textContent ?? '', /already belong to a summary/);
    assert.equal(host.querySelectorAll('.mm-node').length, beforeSummary, 'overlapping summaries are refused');
    const freeNodeA = nodeWithText('F2 edits the text');
    const freeNodeB = nodeWithText('folds a branch');
    assert.ok(freeNodeA);
    assert.ok(freeNodeB);
    await act(async () => {
      pointerDown(freeNodeA);
      pointerUp();
      pointerDown(freeNodeB, { ctrlKey: true });
      pointerUp();
    });
    const freeSummaryButton = [...host.querySelectorAll('.mm-toolbar .mm-btn')].find(button => button.textContent.includes('Summary'));
    await act(async () => { freeSummaryButton.click(); });
    assert.equal(
      host.querySelectorAll('.mm-node').length,
      beforeSummary + 1,
      `summary click adds a node; toast=${host.querySelector('.mm-toast')?.textContent}; editor=${host.querySelector('.mm-inline-editor')?.value}`,
    );
    assert.ok(host.querySelector('.mm-inline-editor'), 'a new summary opens for naming');
    assert.ok([...host.querySelectorAll('.mm-node')].some(node => node.classList.contains('is-summary')));
    await act(async () => {
      host.querySelector('.mm-inline-editor').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await new Promise(resolve => window.setTimeout(resolve, 20));
    });
    assert.equal(host.querySelector('.mm-inline-editor'), null);
    assert.match(host.querySelector('.mm-selection-badge').textContent, /Summary/);

    const mode = host.querySelector('.mm-mode-chip');
    assert.equal(mode.getAttribute('aria-pressed'), 'true');
    await act(async () => { mode.click(); });
    assert.equal(host.querySelector('.mm-mode-chip').getAttribute('aria-pressed'), 'false');

    const mapTab = [...host.querySelectorAll('.mm-inspector-tab')].find(tab => tab.textContent === 'Map');
    assert.ok(mapTab);
    await act(async () => { mapTab.click(); });
    assert.equal(host.querySelectorAll('.mm-option-card').length, 4);
    assert.equal(host.querySelectorAll('.mm-theme-card').length, 6);
    const rightStructure = [...host.querySelectorAll('.mm-option-card')].find(card => card.textContent.includes('Right'));
    assert.ok(rightStructure);
    await act(async () => { rightStructure.click(); });
    assert.equal([...host.querySelectorAll('.mm-option-card')].find(card => card.textContent.includes('Right')).getAttribute('aria-pressed'), 'true');
    assert.ok(host.querySelectorAll('.mm-object-list .mm-btn').length >= 2, 'summaries and boundaries are listed for keyboard selection');

    const exportTrigger = [...host.querySelectorAll('.mm-topbar button')].find(button => button.textContent.includes('Import & export'));
    assert.ok(exportTrigger);
    await act(async () => { exportTrigger.click(); });
    assert.equal(host.querySelectorAll('.mm-export-card').length, 2);
    assert.ok(host.querySelector('.mm-outline-field'));
    await act(async () => {
      host.querySelector('.mm-dialog-head .mm-icon-btn').click();
      await new Promise(resolve => window.setTimeout(resolve, 20));
    });
    assert.equal(host.querySelector('.mm-dialog-backdrop'), null);

    const newMap = host.querySelector('.mm-topbar-actions .mm-new-map');
    assert.ok(newMap);
    await act(async () => { newMap.click(); });
    assert.equal(host.querySelectorAll('.mm-template-card').length, 5);
    assert.ok(host.querySelector('.mm-dialog-backdrop'));
    await act(async () => {
      host.querySelectorAll('.mm-template-card')[1].click();
      await new Promise(resolve => window.setTimeout(resolve, 20));
    });
    assert.equal(host.querySelector('.mm-title-field').value, 'Project plan');
    assert.equal(host.querySelector('.mm-dialog-backdrop'), null);
    assert.ok(host.querySelectorAll('.mm-node').length >= 10);
    assert.equal(host.querySelectorAll('.mm-tabs .mm-tab').length, 2, 'creating a map opens another tab');
    assert.equal(host.querySelector('.mm-tabs .mm-tab.is-active .mm-tab-title').textContent, 'Project plan');
    await act(async () => { host.querySelectorAll('.mm-tabs .mm-tab')[0].click(); });
    assert.equal(host.querySelector('.mm-title-field').value, 'Welcome to mindmap', 'clicking a tab switches to that map');
    assert.equal(host.querySelectorAll('.mm-tabs .mm-tab')[0].getAttribute('aria-selected'), 'true');
    await act(async () => { host.querySelectorAll('.mm-tabs .mm-tab')[1].click(); });
    assert.equal(host.querySelector('.mm-title-field').value, 'Project plan');
    const closeTab = host.querySelectorAll('.mm-tabs .mm-tab')[1].querySelector('.mm-tab-close');
    assert.ok(closeTab, 'each tab offers a close button');
    await act(async () => { closeTab.click(); });
    assert.equal(host.querySelectorAll('.mm-tabs .mm-tab').length, 1, 'closing a tab removes it from the tab bar');
    assert.equal(host.querySelector('.mm-tabs .mm-tab.is-active .mm-tab-title').textContent, 'Welcome to mindmap',
      'closing the active tab switches to the remaining map');
    await act(async () => { host.querySelector('.mm-tabs .mm-tab .mm-tab-close').click(); });
    assert.equal(host.querySelectorAll('.mm-tabs .mm-tab').length, 1, 'the last map cannot be closed');

    await act(async () => {
      const surfaceNow = host.querySelector('.mm-surface');
      surfaceNow.focus();
      const paste = new window.Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(paste, 'clipboardData', {
        value: { getData: type => type === 'text/plain' ? '- Pasted idea\n  > Pasted note' : '' },
      });
      surfaceNow.dispatchEvent(paste);
    });
    assert.ok([...host.querySelectorAll('.mm-node-text')].some(node => node.textContent === 'Pasted idea'), 'Ctrl+V style paste creates a child');
    assert.equal(host.querySelector('.mm-inspector textarea[aria-label="Notes"]')?.value, 'Pasted note', 'blockquotes after pasted items become notes');

    await act(async () => {
      const surfaceNow = host.querySelector('.mm-surface');
      surfaceNow.focus();
      key(surfaceNow, { key: '?' });
    });
    assert.ok(host.querySelector('.mm-shortcuts-grid'));
    assert.ok(host.querySelector('.mm-dialog-backdrop'));
    await act(async () => {
      host.querySelector('.mm-dialog-head .mm-icon-btn').click();
      await new Promise(resolve => window.setTimeout(resolve, 20));
    });
    assert.equal(host.querySelector('.mm-dialog-backdrop'), null);

    const storageProto = Object.getPrototypeOf(window.localStorage);
    const originalSetItem = storageProto.setItem;
    storageProto.setItem = function setItem() {
      throw new window.DOMException('QuotaExceededError', 'QuotaExceededError');
    };
    try {
      await act(async () => {
        host.querySelector('.mm-mode-chip').click();
      });
      let saveErrorSeen = false;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        await act(async () => { await new Promise(resolve => window.setTimeout(resolve, 100)); });
        if (host.querySelector('.mm-save-state.is-error')) {
          saveErrorSeen = true;
          break;
        }
      }
      assert.ok(host.querySelector('.mm-save-state.is-error'), 'a failed write is reflected in the top bar');
      assert.match(host.querySelector('.mm-toast')?.textContent ?? '', /could not be saved|storage may be full/);
    } finally {
      storageProto.setItem = originalSetItem;
    }

    window.innerWidth = 600;
    window.innerHeight = 900;
    await act(async () => {
      window.dispatchEvent(new window.Event('resize'));
      await new Promise(resolve => window.setTimeout(resolve, 60));
    });
    assert.equal(host.querySelector('.mm-library'), null, 'the library sidebar stays removed on mobile');
    assert.equal(host.querySelector('.mm-inspector'), null);
    assert.equal(host.querySelector('.mm-topbar-actions button[aria-label="Show maps"]'), null);
    await act(async () => { host.querySelector('.mm-topbar-actions button[aria-label="Show inspector"]').click(); });
    assert.ok(host.querySelector('.mm-inspector'), 'the inspector opens as an overlay on narrow windows');
  } catch (error) {
    thrown = error;
  } finally {
    if (root) await act(async () => { root.unmount(); });
    dom.window.close();
    for (const [key, descriptor] of Object.entries(savedGlobals)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
  if (thrown) throw thrown;
});
