import type { TailoringPlan } from '../schemas/application.js';

/** Minimum score for each tier. Everything below `good` is `partial`. */
export const MATCH_TIER_THRESHOLDS = { high: 80, good: 60 } as const;

export type MatchTier = 'high' | 'good' | 'partial';

export function matchTier(score: number): MatchTier {
  if (score >= MATCH_TIER_THRESHOLDS.high) return 'high';
  if (score >= MATCH_TIER_THRESHOLDS.good) return 'good';
  return 'partial';
}

/**
 * A plan has a meaningful score unless the job had no assessable requirements.
 * Plans saved before assessments existed (`undefined`) keep their stored score.
 */
export function planMatchScore(
  plan: Pick<TailoringPlan, 'matchScore' | 'requirementAssessments'> | null | undefined
): number | null {
  if (!plan || plan.requirementAssessments?.length === 0) return null;
  return plan.matchScore;
}
