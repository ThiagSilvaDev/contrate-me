import {
  resolveProposalText,
  resolveSkillSelection,
  type TailoringPlan
} from '@contrate-me/shared';
import { reviewItemId } from '../fit/fit-evidence.js';

/** One visible change an AI refinement made to the plan. */
export interface PlanChange {
  /** Plan item id (bullet, record, category), "headline" or "summary". */
  itemId: string;
  /** DOM id of the review element that shows the change. */
  targetId: string;
  label: string;
}

type RecordPlan = TailoringPlan['experiences'][number] | TailoringPlan['projects'][number];

function recordName(record: RecordPlan): string {
  return 'role' in record
    ? [record.role, record.company].filter(Boolean).join(' · ')
    : `Projeto ${record.name}`;
}

function diffRecords(before: RecordPlan[], after: RecordPlan[]): PlanChange[] {
  const previous = new Map(before.map((record) => [record.id, record]));
  return after.flatMap((record) => {
    const old = previous.get(record.id);
    if (!old) return [];
    const name = recordName(record);
    const changes: PlanChange[] = [];
    if (old.included !== record.included) {
      changes.push({
        itemId: record.id,
        targetId: reviewItemId(record.id),
        label: `${record.included ? 'Incluído' : 'Ocultado'}: ${name}`
      });
    }
    const oldBullets = new Map(old.bullets.map((bullet) => [bullet.id, bullet]));
    for (const bullet of record.bullets) {
      const prior = oldBullets.get(bullet.id);
      if (!prior) continue;
      const target = { itemId: bullet.id, targetId: reviewItemId(bullet.id) };
      if (prior.included !== bullet.included) {
        changes.push({
          ...target,
          label: `Bullet ${bullet.included ? 'incluído' : 'ocultado'} em ${name}`
        });
      } else if (resolveProposalText(prior) !== resolveProposalText(bullet)) {
        changes.push({ ...target, label: `Bullet reescrito em ${name}` });
      }
    }
    const kept = new Set(record.bullets.map(({ id }) => id).filter((id) => oldBullets.has(id)));
    const order = (bullets: RecordPlan['bullets']) =>
      bullets.filter(({ id }) => kept.has(id)).map(({ id }) => id);
    if (!sameList(order(old.bullets), order(record.bullets))) {
      changes.push({
        itemId: record.id,
        targetId: reviewItemId(record.id),
        label: `Bullets reordenados em ${name}`
      });
    }
    return changes;
  });
}

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function diffPlans(before: TailoringPlan, after: TailoringPlan): PlanChange[] {
  const changes: PlanChange[] = [];
  if (
    before.headline &&
    after.headline &&
    resolveProposalText(before.headline) !== resolveProposalText(after.headline)
  ) {
    changes.push({ itemId: 'headline', targetId: 'review-headline', label: 'Título reescrito' });
  }
  if (resolveProposalText(before.summary) !== resolveProposalText(after.summary)) {
    changes.push({ itemId: 'summary', targetId: 'review-summary', label: 'Resumo reescrito' });
  }
  changes.push(...diffRecords(before.experiences, after.experiences));
  changes.push(...diffRecords(before.projects, after.projects));

  const categories = new Map(before.skillCategories.map((category) => [category.id, category]));
  for (const category of after.skillCategories) {
    const old = categories.get(category.id);
    if (!old) continue;
    if (
      old.included !== category.included ||
      !sameList(resolveSkillSelection(old), resolveSkillSelection(category))
    ) {
      changes.push({
        itemId: category.id,
        targetId: 'review-skills',
        label: `Habilidades ajustadas: ${category.name}`
      });
    }
  }

  const selections = [
    ['selectedEducationIds', 'review-education', 'Seleção de formação alterada'],
    ['selectedCertificationIds', 'review-certifications', 'Seleção de certificações alterada'],
    ['selectedLanguageIds', 'review-languages', 'Seleção de idiomas alterada']
  ] as const;
  for (const [key, targetId, label] of selections) {
    if (!sameList([...before[key]].sort(), [...after[key]].sort())) {
      changes.push({ itemId: key, targetId, label });
    }
  }
  return changes;
}

/** Ids of plan items that will be printed: evidence outside this set is hidden from the resume. */
export function visiblePlanIds(plan: TailoringPlan): Set<string> {
  const ids = new Set<string>([
    ...plan.selectedEducationIds,
    ...plan.selectedCertificationIds,
    ...plan.selectedLanguageIds
  ]);
  for (const record of [...plan.experiences, ...plan.projects]) {
    if (!record.included) continue;
    ids.add(record.id);
    for (const bullet of record.bullets) if (bullet.included) ids.add(bullet.id);
  }
  for (const category of plan.skillCategories) {
    if (category.included && resolveSkillSelection(category).length) ids.add(category.id);
  }
  return ids;
}
