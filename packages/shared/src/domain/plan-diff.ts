import type { ChangeSource, ChatMessage, PlanChange } from '../schemas/chat.js';
import type {
  BulletProposal,
  EvidenceQuestion,
  SummaryProposal,
  TailoringPlan
} from '../schemas/application.js';
import type { FullProfile } from '../schemas/profile.js';
import { applyResumeEdits } from './resume-edits.js';
import { normalizeProposalText, resolveProposalText, resolveSkillSelection } from './proposal.js';
import { RESUME_SECTION_LABELS } from './resume-sections.js';

/**
 * What changed between two plans, item by item, for the chat's "N alterações"
 * block and the preview highlight. Only what the résumé shows counts: texts,
 * inclusions, bullet order, skills, selections and section order.
 */

export const HIDDEN = '(oculto)';

type TextItem = Pick<
  SummaryProposal,
  'original' | 'proposed' | 'finalText' | 'decision' | 'evidenceIds'
> & {
  included?: boolean;
};

function shownText(item: TextItem | undefined): string {
  if (!item) return '';
  return item.included === false ? HIDDEN : resolveProposalText(item);
}

function sameText(a: string, b: string): boolean {
  return normalizeProposalText(a) === normalizeProposalText(b);
}

function pushText(
  changes: PlanChange[],
  scope: PlanChange['scope'],
  itemId: string,
  label: string,
  before: TextItem | undefined,
  after: TextItem | undefined,
  sourcesOf: (ids: string[] | undefined) => ChangeSource[],
  reason = ''
) {
  const from = shownText(before);
  const to = shownText(after);
  if (sameText(from, to)) return;
  // Hiding a passage or going back to the profile's own text states nothing new.
  const rewritten =
    to !== HIDDEN && Boolean(after) && !sameText(to, after?.original ?? '') && from !== HIDDEN;
  const sources = rewritten ? sourcesOf(after?.evidenceIds) : [];
  changes.push({
    itemId,
    scope,
    label,
    before: from,
    after: to,
    reason,
    ...(sources.length ? { sources } : {})
  });
}

/** Names the cited items the user can recognize; unknown ids are left out. */
function sourceResolver(profile: FullProfile, questions: EvidenceQuestion[]) {
  const sources = new Map<string, ChangeSource>();
  const add = (id: string, label: string, text: string) => {
    if (text.trim()) sources.set(id, { label, text: text.trim() });
  };
  if (profile.basics) {
    add(
      profile.basics.id,
      'Perfil mestre',
      [profile.basics.headline, profile.basics.summary].filter(Boolean).join(' · ')
    );
  }
  for (const record of [...(profile.experiences ?? []), ...(profile.projects ?? [])]) {
    const label =
      'company' in record ? [record.role, record.company].filter(Boolean).join(' · ') : record.name;
    add(record.id, label, label);
    for (const bullet of record.bullets) add(bullet.id, label, bullet.content);
  }
  for (const { id, name, skills } of profile.skillCategories ?? []) {
    add(id, `Habilidades: ${name}`, skills.join(', '));
  }
  for (const { id, name, issuer } of profile.certifications ?? []) {
    add(id, 'Certificações', [name, issuer].filter(Boolean).join(' · '));
  }
  for (const { id, degree, institution } of profile.educations ?? []) {
    add(id, 'Formação', [degree, institution].filter(Boolean).join(' · '));
  }
  for (const { id, question, answer } of questions) add(id, `Sua resposta: ${question}`, answer);
  return (ids: string[] | undefined): ChangeSource[] =>
    [...new Set(ids)].flatMap((id) => sources.get(id) ?? []);
}

type RecordPlan = TailoringPlan['experiences'][number] | TailoringPlan['projects'][number];

export function recordLabel(record: RecordPlan): string {
  return 'company' in record
    ? [record.role, record.company].filter(Boolean).join(' · ')
    : record.name;
}

function diffRecords(
  changes: PlanChange[],
  before: RecordPlan[],
  after: RecordPlan[],
  sourcesOf: (ids: string[] | undefined) => ChangeSource[]
) {
  const previous = new Map(before.map((record) => [record.id, record]));
  for (const record of after) {
    const old = previous.get(record.id);
    if (!old) continue;
    const label = recordLabel(record);
    if (old.included !== record.included) {
      changes.push({
        itemId: record.id,
        scope: 'record',
        label,
        before: old.included ? 'Incluída' : 'Oculta',
        after: record.included ? 'Incluída' : 'Oculta',
        reason: record.reason
      });
    }
    const oldBullets = new Map(old.bullets.map((bullet) => [bullet.id, bullet]));
    record.bullets.forEach((bullet: BulletProposal) =>
      pushText(
        changes,
        'bullet',
        bullet.id,
        label,
        oldBullets.get(bullet.id),
        bullet,
        sourcesOf,
        bullet.reason
      )
    );
    const visibleOrder = (bullets: BulletProposal[]) =>
      bullets.filter(({ included }) => included).map(({ id }) => id);
    const oldOrder = visibleOrder(old.bullets);
    const newOrder = visibleOrder(record.bullets);
    const sameSet =
      oldOrder.length === newOrder.length && oldOrder.every((id) => newOrder.includes(id));
    if (sameSet && oldOrder.join() !== newOrder.join()) {
      changes.push({
        itemId: record.id,
        scope: 'order',
        label,
        before: 'Ordem anterior dos tópicos',
        after: 'Tópicos reordenados',
        reason: ''
      });
    }
  }
}

/** What entered and left a list, by name. */
function listChange(before: string[], after: string[]): Pick<PlanChange, 'added' | 'removed'> {
  return {
    added: after.filter((name) => !before.includes(name)),
    removed: before.filter((name) => !after.includes(name))
  };
}

function diffSelection(
  changes: PlanChange[],
  itemId: string,
  label: string,
  before: string[],
  after: string[],
  names: Map<string, string>
) {
  const { added = [], removed = [] } = listChange(before, after);
  if (!removed.length && !added.length) return;
  const toNames = (ids: string[]) => ids.map((id) => names.get(id) ?? 'Item fora do perfil');
  changes.push({
    itemId,
    scope: 'selection',
    label,
    before: toNames(before).join(', ') || HIDDEN,
    after: toNames(after).join(', ') || HIDDEN,
    added: toNames(added),
    removed: toNames(removed),
    removedIds: removed,
    reason: ''
  });
}

export function diffPlans(
  before: TailoringPlan | null,
  after: TailoringPlan,
  /** Names the selected education, certifications and languages, which the plan keeps as ids. */
  profile: FullProfile,
  /** Evidence questions, so a rewrite can name the answer it used. */
  questions: EvidenceQuestion[] = []
): PlanChange[] {
  if (!before) return [];
  const sourcesOf = sourceResolver(profile, questions);
  const changes: PlanChange[] = [];
  pushText(
    changes,
    'headline',
    'headline',
    'Título',
    before.headline,
    after.headline,
    sourcesOf,
    after.headline?.reason
  );
  pushText(
    changes,
    'summary',
    'summary',
    'Resumo',
    before.summary,
    after.summary,
    sourcesOf,
    after.summary.reason
  );
  diffRecords(changes, before.experiences, after.experiences, sourcesOf);
  diffRecords(changes, before.projects, after.projects, sourcesOf);

  const oldCategories = new Map(before.skillCategories.map((category) => [category.id, category]));
  for (const category of after.skillCategories) {
    const old = oldCategories.get(category.id);
    if (!old) continue;
    const show = (item: typeof category) =>
      item.included ? resolveSkillSelection(item).join(', ') : HIDDEN;
    if (show(old) !== show(category)) {
      changes.push({
        itemId: category.id,
        scope: 'skills',
        label: category.name,
        before: show(old),
        after: show(category),
        ...(old.included &&
          category.included &&
          listChange(resolveSkillSelection(old), resolveSkillSelection(category))),
        reason: category.reason
      });
    }
  }

  const { educations, certifications, languages } = applyResumeEdits(profile, after.resumeEdits);
  diffSelection(
    changes,
    'educations',
    RESUME_SECTION_LABELS.educations,
    before.selectedEducationIds,
    after.selectedEducationIds,
    new Map(
      educations.map((item) => [
        item.id,
        [item.degree, item.fieldOfStudy].filter(Boolean).join(' – ')
      ])
    )
  );
  diffSelection(
    changes,
    'certifications',
    RESUME_SECTION_LABELS.certifications,
    before.selectedCertificationIds,
    after.selectedCertificationIds,
    new Map(certifications.map(({ id, name }) => [id, name]))
  );
  diffSelection(
    changes,
    'languages',
    'Idiomas',
    before.selectedLanguageIds,
    after.selectedLanguageIds,
    new Map(languages.map(({ id, name }) => [id, name]))
  );

  const order = (plan: TailoringPlan) => (plan.sectionOrder ?? []).join(',');
  if (order(before) !== order(after) && after.sectionOrder?.length) {
    changes.push({
      itemId: 'sectionOrder',
      scope: 'order',
      label: 'Ordem das seções',
      before: (before.sectionOrder ?? []).map((key) => RESUME_SECTION_LABELS[key]).join(' → '),
      after: after.sectionOrder.map((key) => RESUME_SECTION_LABELS[key]).join(' → '),
      reason: ''
    });
  }
  return changes;
}

/** Plan item ids a set of changes touched, for highlighting them in the preview. */
export function changedItemIds(changes: PlanChange[]): Set<string> {
  return new Set(changes.map(({ itemId }) => itemId));
}

/**
 * The plan with one text item (headline, summary or a bullet) set to the user's
 * own text, or null when no such item exists. Manual text is an "edited" decision.
 */
export function applyManualPlanEdit(
  plan: TailoringPlan,
  itemId: string,
  text: string
): TailoringPlan | null {
  const edit = <T extends TextItem>(item: T): T => ({
    ...item,
    decision: 'edited',
    finalText: text,
    // The user's own words no longer rest on what the AI cited.
    evidenceIds: undefined,
    included: item.included === false ? true : item.included
  });
  if (itemId === 'summary') return { ...plan, summary: edit(plan.summary) };
  if (itemId === 'headline') {
    return plan.headline ? { ...plan, headline: edit(plan.headline) } : null;
  }
  let found = false;
  const patchRecords = <R extends RecordPlan>(records: R[]): R[] =>
    records.map((record) => {
      if (!record.bullets.some(({ id }) => id === itemId)) return record;
      found = true;
      return {
        ...record,
        bullets: record.bullets.map((bullet) => (bullet.id === itemId ? edit(bullet) : bullet))
      };
    });
  const experiences = patchRecords(plan.experiences);
  const projects = patchRecords(plan.projects);
  return found ? { ...plan, experiences, projects } : null;
}

/**
 * The plan with items shown or hidden by the user, or null when one of them does not
 * exist. The AI's reason goes away: it no longer explains the choice.
 */
export function applyPlanVisibility(
  plan: TailoringPlan,
  profile: Pick<FullProfile, 'educations' | 'certifications' | 'languages'>,
  changes: { itemId: string; included: boolean }[]
): TailoringPlan | null {
  const wanted = new Map(changes.map(({ itemId, included }) => [itemId, included]));
  const pending = new Set(wanted.keys());
  const set = <T extends { included: boolean; reason: string }>(id: string, item: T): T => {
    const included = wanted.get(id);
    pending.delete(id);
    return included === undefined || included === item.included
      ? item
      : { ...item, included, reason: '' };
  };
  const records = <R extends RecordPlan>(items: R[]): R[] =>
    items.map((record) => ({
      ...set(record.id, record),
      bullets: record.bullets.map((bullet) => set(bullet.id, bullet))
    }));
  const select = (selected: string[], items: { id: string }[]): string[] => {
    const next = [...selected];
    for (const { id } of items) {
      const included = wanted.get(id);
      pending.delete(id);
      if (included === undefined || included === next.includes(id)) continue;
      if (included) next.push(id);
      else next.splice(next.indexOf(id), 1);
    }
    return next;
  };
  const next: TailoringPlan = {
    ...plan,
    summary: set('summary', plan.summary),
    experiences: records(plan.experiences),
    projects: records(plan.projects),
    skillCategories: plan.skillCategories.map((category) => set(category.id, category)),
    selectedEducationIds: select(plan.selectedEducationIds, profile.educations),
    selectedCertificationIds: select(plan.selectedCertificationIds, profile.certifications),
    selectedLanguageIds: select(plan.selectedLanguageIds, profile.languages)
  };
  return pending.size ? null : next;
}

/**
 * The plan with one bullet swapped with its visible neighbour; unchanged at the ends
 * of the list and null when no visible bullet has that id.
 */
export function movePlanBullet(
  plan: TailoringPlan,
  itemId: string,
  direction: 'up' | 'down'
): TailoringPlan | null {
  let found = false;
  const move = <R extends RecordPlan>(records: R[]): R[] =>
    records.map((record) => {
      const from = record.bullets.findIndex(({ id, included }) => id === itemId && included);
      if (from < 0) return record;
      found = true;
      const step = direction === 'up' ? -1 : 1;
      let to = from + step;
      while (record.bullets[to] && !record.bullets[to]!.included) to += step;
      if (!record.bullets[to]) return record;
      const bullets = [...record.bullets];
      [bullets[from], bullets[to]] = [bullets[to]!, bullets[from]!];
      return { ...record, bullets };
    });
  const next = { ...plan, experiences: move(plan.experiences), projects: move(plan.projects) };
  return found ? next : null;
}

export interface RevertResult {
  plan: TailoringPlan;
  reverted: PlanChange[];
  /** Changes left alone: the item changed again later, or is no longer in the plan. */
  kept: PlanChange[];
}

const SELECTION_FIELDS = {
  educations: 'selectedEducationIds',
  certifications: 'selectedCertificationIds',
  languages: 'selectedLanguageIds'
} as const;

/** Ids of `items` in the order `reference` has them; ids it lacks keep their place at the end. */
function orderLike<T>(items: T[], idOf: (item: T) => string, reference: string[]): T[] {
  const position = new Map(reference.map((id, index) => [id, index]));
  const rank = (item: T) => position.get(idOf(item)) ?? reference.length;
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
    .map(({ item }) => item);
}

/**
 * Undoes some of the changes `diffPlans(before, after)` listed on top of the
 * `current` plan, which may hold later edits: each item goes back only if it is
 * still as `after` left it, so nothing done afterwards is lost.
 */
export function revertPlanChanges(
  current: TailoringPlan,
  before: TailoringPlan,
  after: TailoringPlan,
  changes: PlanChange[]
): RevertResult {
  let plan = current;
  const reverted: PlanChange[] = [];
  const kept: PlanChange[] = [];

  const revertText = <T extends TextItem>(now: T | undefined, old?: T, left?: T): T | null =>
    now && old && left && sameText(shownText(now), shownText(left)) ? old : null;

  /** Rewrites one record, wherever it is; false when `patch` gives up or finds none. */
  const patchRecord = (
    matches: (record: RecordPlan) => boolean,
    patch: <R extends RecordPlan>(now: R, old: R, left: R) => R | null
  ): boolean => {
    for (const key of ['experiences', 'projects'] as const) {
      const records: RecordPlan[] = plan[key];
      const index = records.findIndex(matches);
      const now = records[index];
      if (!now) continue;
      const old = (before[key] as RecordPlan[]).find(({ id }) => id === now.id);
      const left = (after[key] as RecordPlan[]).find(({ id }) => id === now.id);
      const next = old && left ? patch(now, old, left) : null;
      if (!next) return false;
      plan = { ...plan, [key]: records.map((record, i) => (i === index ? next : record)) };
      return true;
    }
    return false;
  };

  const revert = ({ scope, itemId, removedIds }: PlanChange): boolean => {
    switch (scope) {
      case 'headline': {
        const old = revertText(plan.headline, before.headline, after.headline);
        if (old) plan = { ...plan, headline: old };
        return Boolean(old);
      }
      case 'summary': {
        const old = revertText(plan.summary, before.summary, after.summary);
        if (old) plan = { ...plan, summary: old };
        return Boolean(old);
      }
      case 'record':
        return patchRecord(
          ({ id }) => id === itemId,
          (now, old, left) =>
            now.included === left.included
              ? { ...now, included: old.included, reason: old.reason }
              : null
        );
      case 'bullet':
        return patchRecord(
          ({ bullets }) => bullets.some(({ id }) => id === itemId),
          (now, old, left) => {
            const find = (record: RecordPlan) => record.bullets.find(({ id }) => id === itemId);
            const item = revertText(find(now), find(old), find(left));
            return (
              item && {
                ...now,
                bullets: now.bullets.map((bullet) => (bullet.id === itemId ? item : bullet))
              }
            );
          }
        );
      case 'order': {
        if (itemId === 'sectionOrder') {
          const same = (plan.sectionOrder ?? []).join() === (after.sectionOrder ?? []).join();
          if (same) plan = { ...plan, sectionOrder: before.sectionOrder };
          return same;
        }
        return patchRecord(
          ({ id }) => id === itemId,
          (now, old, left) => {
            const ids = (record: RecordPlan) => record.bullets.map(({ id }) => id);
            return ids(now).join() === ids(left).join()
              ? { ...now, bullets: orderLike(now.bullets, ({ id }) => id, ids(old)) }
              : null;
          }
        );
      }
      case 'skills': {
        const find = (from: TailoringPlan) => from.skillCategories.find(({ id }) => id === itemId);
        const [now, old, left] = [find(plan), find(before), find(after)];
        const show = (item: typeof now) =>
          item && JSON.stringify([item.included, resolveSkillSelection(item)]);
        if (!now || !old || show(now) !== show(left)) return false;
        plan = {
          ...plan,
          skillCategories: plan.skillCategories.map((item) => (item.id === itemId ? old : item))
        };
        return true;
      }
      case 'selection': {
        const field = SELECTION_FIELDS[itemId as keyof typeof SELECTION_FIELDS];
        if (!field) return false;
        // Only what this change added or removed moves; other picks made since stay.
        const { added = [], removed: missing = [] } = listChange(before[field], after[field]);
        // The base of a first draft is today's profile, which may have gained items since.
        const removed = removedIds ?? missing;
        const next = [
          ...plan[field].filter((id) => !added.includes(id)),
          ...removed.filter((id) => !plan[field].includes(id))
        ];
        if (next.join() === plan[field].join()) return false;
        plan = { ...plan, [field]: orderLike(next, (id) => id, before[field]) };
        return true;
      }
    }
  };

  for (const change of changes) (revert(change) ? reverted : kept).push(change);
  return { plan, reverted, kept };
}

/**
 * Positions of the changes undone one by one, by the message that made them.
 * Restoring a version goes back to what was undone when that version was stored, or
 * to nothing when the messages do not say (undos stored before they named their version).
 */
export function undoneChanges(
  messages: Pick<ChatMessage, 'cards'>[]
): Map<string, ReadonlySet<number>> {
  let undone = new Map<string, ReadonlySet<number>>();
  const atVersion = new Map<string, Map<string, ReadonlySet<number>>>();
  for (const card of messages.flatMap(({ cards }) => cards)) {
    if (card.kind === 'restore') {
      undone = new Map(atVersion.get(card.restoredCheckpointId));
    } else if (card.kind === 'undo') {
      const before = undone.get(card.messageId) ?? [];
      undone.set(card.messageId, new Set([...before, ...card.changeIndexes]));
    }
    // A restore message also has a changes card, which names the version it created.
    if ((card.kind === 'undo' || card.kind === 'changes') && card.checkpointId) {
      atVersion.set(card.checkpointId, new Map(undone));
    }
  }
  return undone;
}
