import { describe, expect, it } from 'vitest';
import {
  AI_CALL_OUTCOMES,
  AiCallRecordSchema,
  RETRY_REASONS,
  RetryReasonSchema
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
});
