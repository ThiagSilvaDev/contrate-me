import { matchTier, type ApplicationSummary, type MatchTier } from '@contrate-me/shared';
import { getMatchTierPresentation } from '../applications/presentation.js';
import { computeHistoryStats } from '../applications/history/application-status.js';

export function computeAnalyticsMetrics(items: readonly ApplicationSummary[]) {
  const summary = computeHistoryStats(items);
  const tierCounts: Record<MatchTier, number> = { high: 0, good: 0, partial: 0 };

  for (const { matchScore } of items) {
    if (matchScore !== null) tierCounts[matchTier(matchScore)]++;
  }

  const tiers = ['high', 'good', 'partial'] as const;
  const matchBuckets = tiers.map((tier) => ({
    id: tier,
    label: getMatchTierPresentation(tier).label,
    count: tierCounts[tier]
  }));

  const topApplications = items
    .filter((item) => item.matchScore !== null)
    .sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0))
    .slice(0, 5);

  return { summary, matchBuckets, topApplications };
}
