import type { ChangeSource, PlanChange } from '../schemas/chat.js';
import type { EvidenceQuestion } from '../schemas/evidence.js';
import type { BulletProposal, TailoringPlan } from '../schemas/plan.js';
import type { FullProfile } from '../schemas/profile.js';
import { applyResumeEdits } from './resume-edits.js';
import { resolveSkillSelection } from './proposal.js';
import { RESUME_SECTION_LABELS } from './resume-sections.js';
import {
  HIDDEN,
  listChange,
  recordLabel,
  sameList,
  sameText,
  shownText,
  type RecordPlan,
  type TextItem
} from './plan-items.js';

export { HIDDEN, recordLabel };

/**
 * What changed between two plans, item by item, for the chat's "N alterações"
 * block and the preview highlight. Only what the résumé shows counts: texts,
 * inclusions, bullet order, skills, selections and section order.
 */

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
    const newIds = new Set(newOrder);
    const sameSet = oldOrder.length === newOrder.length && oldOrder.every((id) => newIds.has(id));
    if (sameSet && !sameList(oldOrder, newOrder)) {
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

  if (
    !sameList(before.sectionOrder ?? [], after.sectionOrder ?? []) &&
    after.sectionOrder?.length
  ) {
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
