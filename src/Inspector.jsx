import React, { useEffect, useMemo, useRef } from 'react';
import { branchIndexOf, isSummary, statsOf } from './model.js';
import { themeOf, THEME_IDS, THEMES } from './themes.js';
import { Icon, StructureGlyph } from './icons.jsx';
import { Button, DraftField, IconButton, Switch, cx, useDraft } from './ui.jsx';
import { Markdown } from './markdown.jsx';

function Section({ title, hint, children, action, className }) {
  return (
    <section className={cx('mm-section', className)}>
      <div className="mm-section-head">
        <div>
          <h3>{title}</h3>
          {hint ? <p>{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function NoteEditor({ mapId, nodeId, value, onCommit, t, focusTick, onFocusHandled }) {
  const [draft, setDraft] = useDraft(value ?? '');
  const areaRef = useRef(null);
  useEffect(() => {
    if (!focusTick) return;
    const node = areaRef.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    const end = node.value.length;
    node.setSelectionRange(end, end);
    onFocusHandled?.();
  }, [focusTick]);
  return (
    <div className="mm-note-editor">
      <textarea
        ref={areaRef}
        className="mm-field mm-field-multiline mm-note-field"
        rows={4}
        value={draft}
        aria-label={t('inspector.notes')}
        placeholder={t('inspector.notesPlaceholder')}
        spellCheck
        onChange={event => setDraft(event.target.value)}
        onBlur={() => { if (draft !== (value ?? '')) onCommit(draft); }}
        onKeyDown={event => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      <div className="mm-note-preview-head">
        <span><Icon name="note" size={13} /> {t('inspector.preview')}</span>
        <span className="mm-note-hint">{t('inspector.notesHint')}</span>
      </div>
      <div className={cx('mm-note-preview', !draft.trim() && 'is-empty')}>
        {draft.trim()
          ? <Markdown text={draft} />
          : <p>{t('inspector.noNote')}</p>}
      </div>
    </div>
  );
}

function SelectionBadge({ kind, node, map, measured, theme, t }) {
  let label = t(`inspector.${kind}`);
  let color = theme.selection;
  if (kind === 'topic' && node) {
    if (node.id === map.rootId) {
      label = t('inspector.central');
      color = theme.rootBg;
    } else if (isSummary(node)) {
      label = t('inspector.summary');
      color = theme.summaryBorder;
    } else {
      label = t('inspector.topic');
      const idx = Math.max(0, branchIndexOf(map, node.id, measured.sides));
      color = theme.branches[idx % theme.branches.length]?.stroke ?? theme.selection;
    }
  } else if (kind === 'boundary') {
    color = theme.boundaryBorder;
  } else if (kind === 'relation') {
    color = theme.relation;
  }
  return (
    <span className="mm-selection-badge">
      <span className="mm-badge-dot" style={{ background: color }} />
      {label}
    </span>
  );
}

function TopicPanel({ map, node, measured, state, dispatch, t, theme, noteFocusTick, onNoteFocusHandled }) {
  const root = node.id === map.rootId;
  const summary = isSummary(node);
  const branchIdx = Math.max(0, branchIndexOf(map, node.id, measured.sides));
  const accent = theme.branches[branchIdx % theme.branches.length]?.stroke ?? theme.selection;
  const hasChildren = node.children.length > 0 || node.summaries.length > 0;
  const topicCount = state.multi.length;
  return (
    <>
      <Section
        title={t('inspector.topicSection')}
        hint={summary
          ? t('inspector.summaryCovers', { count: node.summaryOf?.length ?? 0 })
          : null}
      >
        <div className="mm-topic-heading">
          <SelectionBadge kind="topic" node={node} map={map} measured={measured} theme={theme} t={t} />
          {!summary && topicCount > 1 ? (
            <span className="mm-multi-note">{t('inspector.multiSelected', { count: topicCount })}</span>
          ) : null}
        </div>
        <DraftField
          key={`${map.id}:${node.id}:text`}
          value={node.text}
          label={root ? t('inspector.centralText') : t('inspector.text')}
          placeholder={t('inspector.textPlaceholder')}
          multiline
          rows={2}
          onCommit={text => dispatch({ type: 'SET_NODE_TEXT', id: node.id, text })}
        />
        {summary ? (
          <div className="mm-cover-list">
            <span>{t('inspector.covers')}</span>
            {node.summaryOf?.map(id => map.nodes[id]).filter(Boolean).map(item => (
              <span key={item.id} className="mm-cover-chip" style={{ borderColor: accent }}>{item.text || t('canvas.topicPlaceholder')}</span>
            ))}
          </div>
        ) : null}
      </Section>

      <Section title={t('inspector.notes')}>
        <NoteEditor
          mapId={map.id}
          nodeId={node.id}
          value={node.note}
          focusTick={noteFocusTick}
          onFocusHandled={onNoteFocusHandled}
          t={t}
          onCommit={note => dispatch({ type: 'SET_NOTE', id: node.id, note })}
        />
      </Section>

      {!summary ? (
        <Section title={t('inspector.callout')}>
          <DraftField
            key={`${map.id}:${node.id}:callout`}
            value={node.callout}
            label={t('inspector.callout')}
            placeholder={t('inspector.calloutPlaceholder')}
            multiline
            rows={2}
            onCommit={callout => dispatch({ type: 'SET_CALLOUT', id: node.id, callout })}
            ariaDescribedBy={`callout-hint-${node.id}`}
          />
          <p id={`callout-hint-${node.id}`} className="mm-field-hint">{t('inspector.calloutHint')}</p>
        </Section>
      ) : null}

      <Section title={t('inspector.actions')}>
        <div className="mm-action-grid">
          <Button variant="soft" icon="child" onClick={() => dispatch({ type: 'ADD_CHILD', label: t('topic.new') })}>{t('inspector.addChild')}</Button>
          <Button variant="soft" icon="sibling" disabled={root || summary} onClick={() => dispatch({ type: 'ADD_SIBLING', above: false, label: t('topic.new') })}>{t('inspector.addSibling')}</Button>
          <Button variant="soft" icon="edit" onClick={() => dispatch({ type: 'EDIT_BEGIN', kind: 'topic', id: node.id })}>{t('inspector.editText')}</Button>
          <Button variant="ghost" icon="duplicate" disabled={summary} onClick={() => dispatch({ type: 'DUPLICATE_SELECTION', copySuffix: t('copySuffix') })}>{t('inspector.duplicate')}</Button>
          <Button variant="ghost" icon="callout" disabled={summary} onClick={() => dispatch({ type: 'ADD_CALLOUT', label: t('callout.default') })}>{t('inspector.calloutAction')}</Button>
          <Button variant="ghost" icon={node.highlighted ? 'highlight' : 'highlight'} active={!!node.highlighted} disabled={root || summary} onClick={() => dispatch({ type: 'TOGGLE_HIGHLIGHT' })}>
            {node.highlighted ? t('inspector.highlightActive') : t('inspector.highlight')}
          </Button>
          <Button variant="ghost" icon={node.folded ? 'unfold' : 'fold'} disabled={!hasChildren} onClick={() => dispatch({ type: 'TOGGLE_FOLD' })}>
            {node.folded ? t('inspector.unfold') : t('inspector.fold')}
          </Button>
          <Button variant="danger" icon="trash" disabled={root} onClick={() => dispatch({ type: 'DELETE_SELECTION' })}>{t('inspector.delete')}</Button>
        </div>
        {summary ? <p className="mm-field-hint">{t('inspector.summaryNoCallout')}</p> : null}
        {root ? <p className="mm-field-hint">{t('inspector.rootHint')}</p> : null}
        {!root && !summary && state.selection.id === node.id && state.multi.length > 1 ? (
          <p className="mm-field-hint">{t('inspector.multiDeleteHint')}</p>
        ) : null}
      </Section>
    </>
  );
}

function BoundaryPanel({ map, boundary, dispatch, t, theme, measured }) {
  const names = (boundary.covers ?? []).map(id => map.nodes[id]).filter(Boolean).map(n => n.text || t('canvas.topicPlaceholder'));
  return (
    <>
      <Section title={t('inspector.boundary')} hint={t('inspector.boundaryCovers', { count: boundary.covers.length })}>
        <div className="mm-topic-heading">
          <SelectionBadge kind="boundary" map={map} measured={measured} theme={theme} t={t} />
        </div>
        <DraftField
          key={`${map.id}:${boundary.id}:title`}
          value={boundary.title}
          label={t('inspector.boundaryTitle')}
          placeholder={t('canvas.boundaryPlaceholder')}
          multiline
          rows={2}
          onCommit={title => dispatch({ type: 'SET_BOUNDARY_TITLE', id: boundary.id, title })}
        />
        <div className="mm-cover-list">
          <span>{t('inspector.covers')}</span>
          {names.map((name, index) => <span key={index} className="mm-cover-chip">{name}</span>)}
        </div>
      </Section>
      <Section title={t('inspector.actions')}>
        <div className="mm-action-grid">
          <Button variant="soft" icon="edit" onClick={() => dispatch({ type: 'EDIT_BEGIN', kind: 'boundary', id: boundary.id })}>{t('inspector.editTitle')}</Button>
          <Button variant="danger" icon="trash" onClick={() => dispatch({ type: 'DELETE_SELECTION' })}>{t('inspector.deleteBoundary')}</Button>
        </div>
        <p className="mm-field-hint">{t('inspector.boundaryDeleteHint')}</p>
      </Section>
    </>
  );
}

function RelationPanel({ map, relation, dispatch, t, theme, measured }) {
  const from = map.nodes[relation.from];
  const to = map.nodes[relation.to];
  return (
    <>
      <Section title={t('inspector.relation')}>
        <div className="mm-topic-heading">
          <SelectionBadge kind="relation" map={map} measured={measured} theme={theme} t={t} />
        </div>
        <div className="mm-relation-ends">
          <div><span>{t('inspector.from')}</span><strong>{from?.text || t('canvas.topicPlaceholder')}</strong></div>
          <Icon name="chevronRight" size={16} />
          <div><span>{t('inspector.to')}</span><strong>{to?.text || t('canvas.topicPlaceholder')}</strong></div>
        </div>
        <DraftField
          key={`${map.id}:${relation.id}:label`}
          value={relation.label}
          label={t('inspector.relationLabel')}
          placeholder={t('canvas.relationPlaceholder')}
          onCommit={label => dispatch({ type: 'SET_RELATION_LABEL', id: relation.id, label })}
        />
      </Section>
      <Section title={t('inspector.actions')}>
        <div className="mm-action-grid">
          <Button variant="soft" icon="edit" onClick={() => dispatch({ type: 'EDIT_BEGIN', kind: 'relation', id: relation.id })}>{t('inspector.editLabel')}</Button>
          <Button variant="danger" icon="trash" onClick={() => dispatch({ type: 'DELETE_SELECTION' })}>{t('inspector.deleteRelation')}</Button>
        </div>
        <p className="mm-field-hint">{t('inspector.relationDeleteHint')}</p>
      </Section>
    </>
  );
}

function MapPanel({ map, dispatch, t, onOpenExport, onTab, fileStatus, workspaceDir }) {
  const stats = statsOf(map);
  const theme = themeOf(map.theme);
  const summaries = Object.values(map.nodes).filter(isSummary);
  const boundaries = Object.values(map.boundaries);
  const relations = Object.values(map.relations);
  const selectObject = selection => {
    dispatch({ type: 'SELECT', ...selection });
    onTab('topic');
  };
  return (
    <>
      <Section title={t('inspector.mapSection')}>
        <label className="mm-label" htmlFor="mm-map-title-field">{t('inspector.mapTitle')}</label>
        <DraftField
          key={`${map.id}:title`}
          id="mm-map-title-field"
          value={map.title}
          label={t('inspector.mapTitle')}
          placeholder={t('inspector.mapTitlePlaceholder')}
          onCommit={title => dispatch({ type: 'SET_MAP_TITLE', title })}
        />
      </Section>

      <Section title={t('inspector.file')} hint={t('inspector.fileHint')}>
        <div className="mm-file-card">
          <div className="mm-file-path" title={fileStatus.path || workspaceDir || undefined}>
            {fileStatus.path || workspaceDir || t('inspector.noWorkspace')}
          </div>
          <div className={cx('mm-file-state', `is-${fileStatus.state}`)}>
            <span className="mm-file-dot" />
            <span>
              {t(`fileState.${fileStatus.state}`)}
              {fileStatus.message ? ` · ${fileStatus.message}` : ''}
            </span>
          </div>
          {!fileStatus.path ? (
            <p className="mm-field-hint">
              {workspaceDir ? t('inspector.fileAutoCreateHint') : t('inspector.noWorkspaceHint')}
            </p>
          ) : null}
        </div>
      </Section>

      <Section title={t('inspector.structure')} hint={t('inspector.structureHint')}>
        <div className="mm-structure-grid" role="group" aria-label={t('inspector.structure')}>
          {['balanced', 'free', 'right', 'left'].map(item => (
            <button
              key={item}
              type="button"
              aria-pressed={map.structure === item}
              className={cx('mm-option-card', map.structure === item && 'is-on')}
              onClick={() => dispatch({ type: 'SET_STRUCTURE', structure: item })}
            >
              <StructureGlyph structure={item} size={38} />
              <span className="mm-option-title">{t(`inspector.structure.${item}`)}</span>
              <span className="mm-option-desc">{t(`inspector.structure.${item}.desc`)}</span>
            </button>
          ))}
        </div>
      </Section>

      <Section title={t('inspector.theme')} hint={t('inspector.themeHint')}>
        <div className="mm-theme-grid">
          {THEME_IDS.map(id => {
            const palette = THEMES[id];
            return (
              <button
                key={id}
                type="button"
                className={cx('mm-theme-card', map.theme === id && 'is-on')}
                aria-pressed={map.theme === id}
                onClick={() => dispatch({ type: 'SET_THEME', theme: id })}
              >
                <span className="mm-theme-preview" style={{ background: palette.bg }}>
                  <span className="mm-theme-root" style={{ background: palette.rootBg }} />
                  <span className="mm-theme-branches">
                    {palette.branches.slice(0, 4).map((branch, index) => (
                      <span key={index} style={{ background: branch.fill, borderColor: branch.stroke }} />
                    ))}
                  </span>
                </span>
                <span className="mm-theme-name">{t(`inspector.theme.${id}`)}</span>
                {map.theme === id ? <span className="mm-theme-check"><Icon name="check" size={12} /></span> : null}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title={t('inspector.layout')}>
        <div className="mm-switch-row">
          <div>
            <label htmlFor="mm-auto-align">{t('inspector.autoAlign')}</label>
            <p>{t('inspector.autoAlignHint')}</p>
          </div>
          <Switch
            id="mm-auto-align"
            checked={map.autoAlign}
            label={t('inspector.autoAlign')}
            onChange={value => dispatch({ type: 'SET_AUTO_ALIGN', value })}
          />
        </div>
        <div className="mm-inline-actions">
          <Button variant="soft" icon="fit" onClick={() => dispatch({ type: 'RESET_LAYOUT' })}>{t('inspector.resetLayout')}</Button>
        </div>
        <p className="mm-field-hint">{t('inspector.resetLayoutHint')}</p>
      </Section>

      {summaries.length || boundaries.length || relations.length ? (
        <Section title={t('inspector.objects')} hint={t('inspector.objectsHint')}>
          <div className="mm-object-list">
            {summaries.map(summary => (
              <Button
                key={summary.id}
                variant="soft"
                icon="summary"
                ariaLabel={`${t('inspector.summary')}: ${summary.text || t('canvas.topicPlaceholder')}`}
                onClick={() => selectObject({ kind: 'topic', id: summary.id })}
              >{summary.text || t('canvas.topicPlaceholder')}</Button>
            ))}
            {boundaries.map(boundary => (
              <Button
                key={boundary.id}
                variant="soft"
                icon="boundary"
                ariaLabel={`${t('inspector.boundary')}: ${boundary.title || t('canvas.boundaryPlaceholder')}`}
                onClick={() => selectObject({ kind: 'boundary', id: boundary.id })}
              >{boundary.title || t('canvas.boundaryPlaceholder')}</Button>
            ))}
            {relations.map(relation => (
              <Button
                key={relation.id}
                variant="soft"
                icon="relation"
                ariaLabel={`${t('inspector.relation')}: ${relation.label || t('canvas.relationPlaceholder')}`}
                onClick={() => selectObject({ kind: 'relation', id: relation.id })}
              >{relation.label || t('canvas.relationPlaceholder')}</Button>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title={t('inspector.stats')}>
        <div className="mm-stats-grid">
          <div><strong>{stats.topics}</strong><span>{t('inspector.statTopics')}</span></div>
          <div><strong>{stats.notes}</strong><span>{t('inspector.statNotes')}</span></div>
          <div><strong>{stats.summaries}</strong><span>{t('inspector.statSummaries')}</span></div>
          <div><strong>{stats.boundaries}</strong><span>{t('inspector.statBoundaries')}</span></div>
          <div><strong>{stats.relations}</strong><span>{t('inspector.statRelations')}</span></div>
          <div><strong>{stats.highlighted}</strong><span>{t('inspector.statHighlighted')}</span></div>
        </div>
        <div className="mm-inline-actions">
          <Button variant="soft" icon="export" onClick={onOpenExport}>{t('inspector.importExport')}</Button>
        </div>
      </Section>
    </>
  );
}

export function Inspector({
  map, measured, state, dispatch, t, tab, onTab, onClose, noteFocusTick, onNoteFocusHandled, onOpenExport,
  fileStatus, workspaceDir,
}) {
  const theme = themeOf(map.theme);
  const sel = state.selection;
  const node = sel.kind === 'topic' ? map.nodes[sel.id] : null;
  const boundary = sel.kind === 'boundary' ? map.boundaries[sel.id] : null;
  const relation = sel.kind === 'relation' ? map.relations[sel.id] : null;
  return (
    <aside className="mm-inspector" aria-label={t('inspector.title')}>
      <header className="mm-panel-head">
        <div>
          <h2>{t('inspector.title')}</h2>
          <p>{t('inspector.subtitle')}</p>
        </div>
        <IconButton icon="close" label={t('topbar.inspectorHide')} size={16} onClick={onClose} />
      </header>
      <div className="mm-inspector-tabs" role="group" aria-label={t('inspector.title')}>
        <button
          type="button"
          aria-pressed={tab === 'topic'}
          className={cx('mm-inspector-tab', tab === 'topic' && 'is-on')}
          onClick={() => onTab('topic')}
        >{t('inspector.tabTopic')}</button>
        <button
          type="button"
          aria-pressed={tab === 'map'}
          className={cx('mm-inspector-tab', tab === 'map' && 'is-on')}
          onClick={() => onTab('map')}
        >{t('inspector.tabMap')}</button>
      </div>
      <div className="mm-inspector-body">
        {tab === 'map' ? (
          <MapPanel
            map={map}
            dispatch={dispatch}
            t={t}
            onOpenExport={onOpenExport}
            onTab={onTab}
            fileStatus={fileStatus}
            workspaceDir={workspaceDir}
          />
        ) : node ? (
          <TopicPanel
            key={`${map.id}:${node.id}`}
            map={map}
            node={node}
            measured={measured}
            state={state}
            dispatch={dispatch}
            t={t}
            theme={theme}
            noteFocusTick={noteFocusTick}
            onNoteFocusHandled={onNoteFocusHandled}
          />
        ) : boundary ? (
          <BoundaryPanel
            key={`${map.id}:${boundary.id}`}
            map={map}
            boundary={boundary}
            measured={measured}
            dispatch={dispatch}
            t={t}
            theme={theme}
          />
        ) : relation ? (
          <RelationPanel
            key={`${map.id}:${relation.id}`}
            map={map}
            relation={relation}
            measured={measured}
            dispatch={dispatch}
            t={t}
            theme={theme}
          />
        ) : (
          <div className="mm-inspector-empty">
            <Icon name="info" size={22} />
            <p>{t('inspector.selectSomething')}</p>
          </div>
        )}
      </div>
    </aside>
  );
}
