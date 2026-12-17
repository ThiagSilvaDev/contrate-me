import type { PlanChange } from '../schemas/chat.js';
import type { TailoringPlan } from '../schemas/plan.js';
import { resolveSkillSelection } from './proposal.js';
import {
  listChange,
  sameList,
  sameText,
  shownText,
  type RecordPlan,
  type TextItem
} from './plan-items.js';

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

  // `before` and `after` never change: index their records by id once.
  const recordsById = (from: TailoringPlan) => ({
    experiences: new Map<string, RecordPlan>(from.experiences.map((record) => [record.id, record])),
    projects: new Map<string, RecordPlan>(from.projects.map((record) => [record.id, record]))
  });
  const beforeRecords = recordsById(before);
  const afterRecords = recordsById(after);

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
      const old = beforeRecords[key].get(now.id);
      const left = afterRecords[key].get(now.id);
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
          const same = sameList(plan.sectionOrder ?? [], after.sectionOrder ?? []);
          if (same) plan = { ...plan, sectionOrder: before.sectionOrder };
          return same;
        }
        return patchRecord(
          ({ id }) => id === itemId,
          (now, old, left) => {
            const ids = (record: RecordPlan) => record.bullets.map(({ id }) => id);
            return sameList(ids(now), ids(left))
              ? { ...now, bullets: orderLike(now.bullets, ({ id }) => id, ids(old)) }
              : null;
          }
        );
      }
      case 'skills': {
        const find = (from: TailoringPlan) => from.skillCategories.find(({ id }) => id === itemId);
        const [now, old, left] = [find(plan), find(before), find(after)];
        type Category = TailoringPlan['skillCategories'][number];
        const same = (a: Category, b: Category) =>
          a.included === b.included && sameList(resolveSkillSelection(a), resolveSkillSelection(b));
        if (!now || !old || !left || !same(now, left)) return false;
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
        const addedIds = new Set(added);
        const selected = new Set(plan[field]);
        const next = [
          ...plan[field].filter((id) => !addedIds.has(id)),
          ...removed.filter((id) => !selected.has(id))
        ];
        if (sameList(next, plan[field])) return false;
        plan = { ...plan, [field]: orderLike(next, (id) => id, before[field]) };
        return true;
      }
    }
  };

  for (const change of changes) (revert(change) ? reverted : kept).push(change);
  return { plan, reverted, kept };
}
