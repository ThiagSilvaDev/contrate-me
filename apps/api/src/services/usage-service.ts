import type { ApplicationUsageSummary, UsageQuery, UsageSummary } from '@contrate-me/shared';
import { DEFAULT_AI_USAGE_RETENTION_MONTHS } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import * as aiUsageRepo from '../repositories/ai-usage-repository.js';

/** Read-side workflows and retention cleanup for AI usage and spend summaries. */
export class UsageService {
  constructor(private readonly db: AppDatabase) {}

  summarize(query: UsageQuery): Promise<UsageSummary> {
    return aiUsageRepo.summarizeUsage(this.db, query);
  }

  forApplication(applicationId: string): Promise<ApplicationUsageSummary> {
    return aiUsageRepo.summaryForApplication(this.db, applicationId);
  }

  /** Deletes `ai_calls` rows older than `months` calendar months before `now`. */
  purgeOlderThanMonths(
    months: number = DEFAULT_AI_USAGE_RETENTION_MONTHS,
    now: Date = new Date()
  ): Promise<number> {
    const cutoff = new Date(now.getTime());
    cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
    return aiUsageRepo.deleteAiCallsOlderThan(this.db, cutoff.toISOString());
  }
}
