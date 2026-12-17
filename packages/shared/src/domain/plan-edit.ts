import type { TailoringPlan } from '../schemas/plan.js';
import type { FullProfile } from '../schemas/profile.js';
import type { RecordPlan, TextItem } from './plan-items.js';

/** Changes the user makes by hand to a plan: text edits, visibility and bullet order. */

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
