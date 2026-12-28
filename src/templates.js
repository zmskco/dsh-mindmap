/** Built-in starter maps. All visible copy resolves through the DSH locale service. */

import {
  addChild,
  createBoundary,
  createMap,
  createRelation,
  createSummary,
  setCallout,
  setNodeText,
  setNote,
} from './model.js';

export const TEMPLATE_IDS = ['blank', 'project', 'weekly', 'decision', 'welcome'];

export function templateTitle(id, t) {
  return t(`template.${id}.title`);
}

export function createTemplate(id, t) {
  if (id === 'blank') return createMap({ title: t('template.blank.title'), rootText: t('template.blank.root'), theme: 'classic' });
  if (id === 'project') return buildProject(t);
  if (id === 'weekly') return buildWeekly(t);
  if (id === 'decision') return buildDecision(t);
  return buildWelcome(t);
}

function add(map, parentId, text) {
  return addChild(map, parentId, text);
}

function buildProject(t) {
  const map = createMap({
    title: t('template.project.title'),
    rootText: t('template.project.root'),
    structure: 'balanced',
    theme: 'ocean',
  });
  const root = map.rootId;
  const goals = add(map, root, t('template.project.goals'));
  add(map, goals, t('template.project.goals.1'));
  add(map, goals, t('template.project.goals.2'));
  add(map, goals, t('template.project.goals.3'));
  const scope = add(map, root, t('template.project.scope'));
  add(map, scope, t('template.project.scope.1'));
  add(map, scope, t('template.project.scope.2'));
  const timeline = add(map, root, t('template.project.timeline'));
  add(map, timeline, t('template.project.timeline.1'));
  add(map, timeline, t('template.project.timeline.2'));
  add(map, timeline, t('template.project.timeline.3'));
  const risks = add(map, root, t('template.project.risks'));
  add(map, risks, t('template.project.risks.1'));
  add(map, risks, t('template.project.risks.2'));
  setNote(map, timeline, t('template.project.note'));
  return map;
}

function buildWeekly(t) {
  const map = createMap({
    title: t('template.weekly.title'),
    rootText: t('template.weekly.root'),
    structure: 'balanced',
    theme: 'pastel',
  });
  const root = map.rootId;
  const wins = add(map, root, t('template.weekly.wins'));
  add(map, wins, t('template.weekly.wins.1'));
  add(map, wins, t('template.weekly.wins.2'));
  add(map, wins, t('template.weekly.wins.3'));
  const challenges = add(map, root, t('template.weekly.challenges'));
  add(map, challenges, t('template.weekly.challenges.1'));
  add(map, challenges, t('template.weekly.challenges.2'));
  const next = add(map, root, t('template.weekly.next'));
  add(map, next, t('template.weekly.next.1'));
  add(map, next, t('template.weekly.next.2'));
  add(map, next, t('template.weekly.next.3'));
  const notes = add(map, root, t('template.weekly.notes'));
  add(map, notes, t('template.weekly.notes.1'));
  add(map, notes, t('template.weekly.notes.2'));
  setNote(map, root, t('template.weekly.note'));
  return map;
}

function buildDecision(t) {
  const map = createMap({
    title: t('template.decision.title'),
    rootText: t('template.decision.root'),
    structure: 'balanced',
    theme: 'forest',
    autoAlign: true,
  });
  const root = map.rootId;
  const optionA = add(map, root, t('template.decision.a'));
  add(map, optionA, t('template.decision.pros'));
  add(map, optionA, t('template.decision.cons'));
  const optionB = add(map, root, t('template.decision.b'));
  add(map, optionB, t('template.decision.pros'));
  add(map, optionB, t('template.decision.cons'));
  const criteria = add(map, root, t('template.decision.criteria'));
  add(map, criteria, t('template.decision.cost'));
  add(map, criteria, t('template.decision.speed'));
  add(map, criteria, t('template.decision.risk'));
  setCallout(map, root, t('template.decision.callout'));
  return map;
}

function buildWelcome(t) {
  const map = createMap({
    title: t('template.welcome.title'),
    rootText: t('template.welcome.root'),
    structure: 'balanced',
    theme: 'classic',
    autoAlign: true,
  });
  const root = map.rootId;
  setCallout(map, root, t('template.welcome.callout'));

  const start = add(map, root, t('template.welcome.start'));
  const s1 = add(map, start, t('template.welcome.start.1'));
  const s2 = add(map, start, t('template.welcome.start.2'));
  add(map, start, t('template.welcome.start.3'));
  add(map, start, t('template.welcome.start.4'));

  const yours = add(map, root, t('template.welcome.yours'));
  const y1 = add(map, yours, t('template.welcome.yours.1'));
  const y2 = add(map, yours, t('template.welcome.yours.2'));
  const y3 = add(map, yours, t('template.welcome.yours.3'));

  const further = add(map, root, t('template.welcome.further'));
  const f1 = add(map, further, t('template.welcome.further.1'));
  add(map, further, t('template.welcome.further.2'));
  add(map, further, t('template.welcome.further.3'));

  map.nodes[yours].highlighted = true;
  setNote(map, further, t('template.welcome.note'));
  createSummary(map, [s1, s2], t('template.welcome.summary'));
  createBoundary(map, [y2, y3], t('template.welcome.boundary'));
  createRelation(map, f1, y1, t('template.welcome.relation'));
  setNodeText(map, map.rootId, t('template.welcome.root'));
  return map;
}
