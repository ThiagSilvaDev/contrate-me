import { describe, expect, it } from 'vitest';
import {
  AI_CALL_OUTCOMES,
  AiCallRecordSchema,
  ApplicationUsageSummarySchema,
  RETRY_REASONS,
  RetryReasonSchema,
  UsageQuerySchema,
  UsageSummarySchema
} from '../index.js';

describe('AI usage schemas', () => {
  it('exposes the four call outcomes and all retry reasons', () => {
    expect(AI_CALL_OUTCOMES).toEqual(['accepted', 'retried', 'failed', 'aborted']);
    expect(RETRY_REASONS).toContain('invalid_json');
    expect(RETRY_REASONS).toContain('rejected_rewrites');
    expect(RetryReasonSchema.safeParse('schema').success).toBe(true);
    expect(RetryReasonSchema.safeParse('unknown').success).toBe(false);
  });

  it('validates a complete AI call record', () => {
    const record = {
      id: 'call-1',
      createdAt: '2026-12-19T12:00:00.000Z',
      applicationId: 'app-1',
      chatMessageId: 'msg-1',
      step: 'analyzeJob',
      provider: 'deepseek',
      model: 'deepseek-flash',
      reasoning: 'off',
      attempt: 1,
      transportAttempt: 1,
      outcome: 'accepted',
      errorKind: null,
      httpStatus: null,
      durationMs: 420,
      promptTokens: 1200,
      cachedTokens: 400,
      cacheMissTokens: 800,
      completionTokens: 250,
      reasoningTokens: null,
      retryReason: null,
      schemaIssues: null,
      rejections: null,
      estCostMicros: 542
    };
    expect(AiCallRecordSchema.parse(record)).toEqual(record);
  });

  it('validates partial rejection reason maps and error outcomes', () => {
    const failed = AiCallRecordSchema.parse({
      id: 'call-2',
      createdAt: '2026-12-19T12:01:00.000Z',
      applicationId: null,
      chatMessageId: null,
      step: 'chatEdit',
      provider: 'openai',
      model: 'gpt-6.2-sol',
      reasoning: 'high',
      attempt: 2,
      outcome: 'retried',
      errorKind: null,
      httpStatus: null,
      durationMs: 1850,
      promptTokens: 3000,
      cachedTokens: 1000,
      cacheMissTokens: null,
      completionTokens: 500,
      reasoningTokens: 300,
      retryReason: 'rejected_rewrites',
      schemaIssues: null,
      rejections: { number: 2, evidence: 1 },
      estCostMicros: 9100
    });
    expect(failed.rejections).toEqual({ number: 2, evidence: 1 });
  });

  it('validates usage queries and rejects inverted or malformed date ranges', () => {
    expect(UsageQuerySchema.parse({})).toEqual({ groupBy: 'model' });
    expect(
      UsageQuerySchema.parse({
        from: '2026-12-01',
        to: '2026-12-31',
        groupBy: 'day'
      })
    ).toEqual({ from: '2026-12-01', to: '2026-12-31', groupBy: 'day' });
    expect(UsageQuerySchema.safeParse({ from: '2026-12-31', to: '2026-12-01' }).success).toBe(
      false
    );
    expect(UsageQuerySchema.safeParse({ from: 'not-a-date' }).success).toBe(false);
    expect(UsageQuerySchema.safeParse({ groupBy: 'invalid' }).success).toBe(false);
  });

  it('validates usage summary and application usage summary responses', () => {
    const totals = {
      calls: 4,
      failedCalls: 1,
      abortedCalls: 0,
      retriedCalls: 1,
      promptTokens: 5000,
      cachedTokens: 2000,
      completionTokens: 800,
      reasoningTokens: 200,
      estCostMicros: 12500,
      estCostUsd: 0.0125
    };
    const summary = UsageSummarySchema.parse({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-31T23:59:59.999Z',
      groupBy: 'model',
      totals,
      rows: [{ key: 'deepseek-flash', ...totals }],
      pricingAsOf: '2026-12-19'
    });
    expect(summary.rows[0]?.key).toBe('deepseek-flash');

    const appSummary = ApplicationUsageSummarySchema.parse({
      applicationId: 'app-1',
      totals,
      rows: [{ key: 'deepseek-flash', ...totals }],
      pricingAsOf: '2026-12-19'
    });
    expect(appSummary.applicationId).toBe('app-1');
  });
});
