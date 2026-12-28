/** Browser entry for the mindmap bundle: dictionaries, sidebar launcher and main page. */

import React from 'react';
import { MindmapApp } from './MindmapApp.jsx';
import { MindmapGlyph } from './icons.jsx';
import { en, zh } from './locales.js';
import { currentMainSession, workspaceDirectoryOf } from './workspacePath.js';

export const NS = 'mindmap';
export const inject = ['slots', 'locale'];

function MindmapPage(props) {
  const Portal = props.useDocumentPortal();
  const session = props.useSessions(currentMainSession);
  const workspaces = props.useWorkspaces(snapshot => snapshot);
  const workspaceDir = workspaceDirectoryOf(session, workspaces);
  return <MindmapApp t={props.t} Portal={Portal} workspaceDir={workspaceDir} sessionId={session?.id ?? null} />;
}

function PanelIcon({ size }) {
  return <MindmapGlyph size={size} />;
}

export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'mindmap: dictionaries');
  const t = ctx.locale.bind(NS);
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: 'mindmap',
    locale: NS,
  }, MindmapPage));
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: 'mindmap',
    order: 30,
    locale: NS,
    label: () => t('panel.label'),
  }, PanelIcon));
}
