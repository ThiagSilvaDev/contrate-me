import type { ApplicationUsageSummary, UsageQuery, UsageSummary } from '@contrate-me/shared';
import { DEFAULT_AI_USAGE_RETENTION_MONTHS } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import * as aiUsageRepo from '../repositories/ai-usage-repository.js';
import { requireApplicationRow } from './application-lookup.js';

/** One user's AI usage and spend. */
export class UsageService {
  constructor(
    private readonly db: AppDatabase,
    private readonly userId: string
  ) {}

  summarize(query: UsageQuery): Promise<UsageSummary> {
    return aiUsageRepo.summarizeUsage(this.db, this.userId, query);
  }

  /** Also for a deleted application, whose spend stays; someone else's is a 404. */
  async forApplication(applicationId: string): Promise<ApplicationUsageSummary> {
    const usage = await aiUsageRepo.summaryForApplication(this.db, this.userId, applicationId);
    if (usage.totals.calls === 0) {
      await requireApplicationRow(this.db, this.userId, applicationId);
    }
    return usage;
  }
}

/**
 * Deletes everyone's `ai_calls` rows from before the `months` calendar months that precede
 * this one. Only whole months go, so what counts toward the current limits always stays.
 */
export function purgeUsageOlderThanMonths(
  db: AppDatabase,
  months: number = DEFAULT_AI_USAGE_RETENTION_MONTHS,
  now: Date = new Date()
): Promise<number> {
  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 1));
  return aiUsageRepo.deleteAiCallsOlderThan(db, cutoff.toISOString());
}
