import type { PlanChange } from '../schemas/chat.js';
import type { BulletProposal, SummaryProposal, TailoringPlan } from '../schemas/application.js';
import type { FullProfile } from '../schemas/profile.js';
import { applyResumeEdits } from './resume-edits.js';
import { normalizeProposalText, resolveProposalText, resolveSkillSelection } from './proposal.js';
import { RESUME_SECTION_LABELS } from './resume-sections.js';

/**
 * What changed between two plans, item by item, for the chat's "N alterações"
 * block and the preview highlight. Only what the résumé shows counts: texts,
 * inclusions, bullet order, skills, selections and section order.
 */

const HIDDEN = '(oculto)';

type TextItem = Pick<SummaryProposal, 'original' | 'proposed' | 'finalText' | 'decision'> & {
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
  reason = ''
) {
  const from = shownText(before);
  const to = shownText(after);
  if (!sameText(from, to)) changes.push({ itemId, scope, label, before: from, after: to, reason });
}

type RecordPlan = TailoringPlan['experiences'][number] | TailoringPlan['projects'][number];

export function recordLabel(record: RecordPlan): string {
  return 'company' in record
    ? [record.role, record.company].filter(Boolean).join(' · ')
    : record.name;
}

function diffRecords(changes: PlanChange[], before: RecordPlan[], after: RecordPlan[]) {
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
        before: 'Ordem anterior dos bullets',
        after: 'Bullets reordenados por relevância',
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
    reason: ''
  });
}

export function diffPlans(
  before: TailoringPlan | null,
  after: TailoringPlan,
  /** Names the selected education, certifications and languages, which the plan keeps as ids. */
  profile: FullProfile
): PlanChange[] {
  if (!before) return [];
  const changes: PlanChange[] = [];
  pushText(
    changes,
    'headline',
    'headline',
    'Título',
    before.headline,
    after.headline,
    after.headline?.reason
  );
  pushText(
    changes,
    'summary',
    'summary',
    'Resumo',
    before.summary,
    after.summary,
    after.summary.reason
  );
  diffRecords(changes, before.experiences, after.experiences);
  diffRecords(changes, before.projects, after.projects);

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
