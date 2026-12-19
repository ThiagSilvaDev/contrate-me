import type { ApplicationUsageSummary, UsageQuery, UsageSummary } from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import * as aiUsageRepo from '../repositories/ai-usage-repository.js';

/** Read-side workflows for AI usage and spend summaries. */
export class UsageService {
  constructor(private readonly db: AppDatabase) {}

  summarize(query: UsageQuery): Promise<UsageSummary> {
    return aiUsageRepo.summarizeUsage(this.db, query);
  }

  forApplication(applicationId: string): Promise<ApplicationUsageSummary> {
    return aiUsageRepo.summaryForApplication(this.db, applicationId);
  }
}
