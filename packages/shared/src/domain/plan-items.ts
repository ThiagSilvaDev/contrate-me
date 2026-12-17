import type { PlanChange } from '../schemas/chat.js';
import type { SummaryProposal, TailoringPlan } from '../schemas/plan.js';
import { normalizeProposalText, resolveProposalText } from './proposal.js';

/**
 * Helpers the plan diff, edit and revert modules share. Not part of the public
 * barrel, except for what `plan-diff.ts` re-exports.
 */

/** How a hidden passage reads in a change. */
export const HIDDEN = '(oculto)';

export type TextItem = Pick<
  SummaryProposal,
  'original' | 'proposed' | 'finalText' | 'decision' | 'evidenceIds'
> & {
  included?: boolean;
};

export type RecordPlan = TailoringPlan['experiences'][number] | TailoringPlan['projects'][number];

export function shownText(item: TextItem | undefined): string {
  if (!item) return '';
  return item.included === false ? HIDDEN : resolveProposalText(item);
}

export function sameText(a: string, b: string): boolean {
  return normalizeProposalText(a) === normalizeProposalText(b);
}

/** Same items in the same order. */
export function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/** What entered and left a list, by name. */
export function listChange(
  before: readonly string[],
  after: readonly string[]
): Pick<PlanChange, 'added' | 'removed'> {
  const had = new Set(before);
  const has = new Set(after);
  return {
    added: after.filter((name) => !had.has(name)),
    removed: before.filter((name) => !has.has(name))
  };
}

export function recordLabel(record: RecordPlan): string {
  return 'company' in record
    ? [record.role, record.company].filter(Boolean).join(' · ')
    : record.name;
}
