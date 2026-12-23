import crypto from 'node:crypto';
import { estimateCostMicros } from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import * as aiUsageRepo from '../repositories/ai-usage-repository.js';
import { getAiContext } from './ai/ai-context.js';
import type { AiCallUsage } from './ai/ai-usage.js';

export interface AiUsageRecorderDeps {
  db: AppDatabase;
  logWarn?: (err: unknown, message: string) => void;
  now?: () => Date;
  insert?: typeof aiUsageRepo.insertAiCall;
}

/**
 * Persists AI call metadata into `ai_calls` without slowing or failing AI steps.
 * Writes are fire-and-forget; any insert failure is logged as a warning and swallowed.
 */
export class AiUsageRecorder {
  private readonly pending = new Set<Promise<void>>();
  private readonly now: () => Date;
  private readonly insert: typeof aiUsageRepo.insertAiCall;

  constructor(private readonly deps: AiUsageRecorderDeps) {
    this.now = deps.now ?? (() => new Date());
    this.insert = deps.insert ?? aiUsageRepo.insertAiCall;
  }

  record(usage: AiCallUsage): void {
    // Capture AsyncLocalStorage context synchronously while inside the AI call.
    const ctx = getAiContext();
    if (!ctx.userId) {
      // The budget check refuses such a call before it is made.
      this.deps.logWarn?.(new Error('AI call without a user'), 'Failed to record AI call usage');
      return;
    }
    const row: aiUsageRepo.NewAiCallRow = {
      id: crypto.randomUUID(),
      userId: ctx.userId,
      createdAt: this.now().toISOString(),
      applicationId: ctx.applicationId ?? null,
      chatMessageId: ctx.chatMessageId ?? null,
      step: usage.step,
      provider: usage.provider,
      model: usage.model,
      reasoning: usage.reasoning,
      attempt: usage.attempt,
      transportAttempt: usage.transportAttempt ?? 1,
      outcome: usage.outcome,
      errorKind: usage.errorKind ?? null,
      httpStatus: usage.httpStatus ?? null,
      durationMs: usage.durationMs,
      promptTokens: usage.promptTokens ?? null,
      cachedTokens: usage.cachedTokens ?? null,
      cacheMissTokens: usage.cacheMissTokens ?? null,
      completionTokens: usage.completionTokens ?? null,
      reasoningTokens: usage.reasoningTokens ?? null,
      retryReason: usage.retryReason ?? null,
      schemaIssues: usage.schemaIssues ?? null,
      rejectionsJson: usage.rejections ? JSON.stringify(usage.rejections) : null,
      estCostMicros: estimateCostMicros(usage.model, usage.assumedTokens ?? usage)
    };

    const task = this.persist(row);
    this.pending.add(task);
    void task.finally(() => {
      this.pending.delete(task);
    });
  }

  private async persist(row: aiUsageRepo.NewAiCallRow): Promise<void> {
    try {
      await this.insert(this.deps.db, row);
    } catch (err) {
      this.deps.logWarn?.(err, 'Failed to record AI call usage');
    }
  }

  /** Waits for in-flight writes to settle: before a budget check, at shutdown and in tests. */
  async flush(): Promise<void> {
    await Promise.all([...this.pending]);
  }
}
