import type { DensityPreset, TailoringPlan } from '../schemas/application.js';
import { resolveProposalText } from './proposal.js';

/** Résumé length the AI proposal aims for; null leaves the length to relevance alone. */
export type TargetPages = 1 | 2 | null;

export const DEFAULT_TARGET_PAGES: TargetPages = 2;

/*
 * Words of summary and bullets that fit the single-column Word export, measured on
 * generated résumés: the first page also holds the header, skills and education,
 * so it fits fewer words than the pages after it. These are estimates for the
 * model, not a layout guarantee; the generated PDF reports the real page count.
 */
const FIRST_PAGE_WORDS = 240;
const EXTRA_PAGE_WORDS = 420;
const COMPACT_FACTOR = 1.15;

export function resumeWordBudget(targetPages: 1 | 2, density: DensityPreset = 'normal'): number {
  const words = FIRST_PAGE_WORDS + (targetPages - 1) * EXTRA_PAGE_WORDS;
  return Math.round(density === 'compact' ? words * COMPACT_FACTOR : words);
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Words and bullets the plan would print in the summary and in included records. */
export function planContentSize(plan: TailoringPlan): { words: number; bullets: number } {
  let words = plan.summary.included ? countWords(resolveProposalText(plan.summary)) : 0;
  let bullets = 0;
  for (const record of [...plan.experiences, ...plan.projects]) {
    if (!record.included) continue;
    for (const bullet of record.bullets) {
      if (!bullet.included) continue;
      bullets += 1;
      words += countWords(resolveProposalText(bullet));
    }
  }
  return { words, bullets };
}
