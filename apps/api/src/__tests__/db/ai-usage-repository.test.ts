import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteAiCallsOlderThan,
  insertAiCall,
  summarizeUsage,
  summaryForApplication,
  type NewAiCallRow
} from '../../repositories/ai-usage-repository.js';
import { purgeUsageOlderThanMonths } from '../../services/usage-service.js';
import { createTestDatabase, type TestDatabaseHandle } from '../test-helpers.js';

function callRow(overrides: Partial<NewAiCallRow> = {}): NewAiCallRow {
  return {
    id: crypto.randomUUID(),
    userId: 'user-marina',
    createdAt: '2026-12-10T10:00:00.000Z',
    applicationId: 'app-1',
    chatMessageId: null,
    step: 'analyzeJob',
    provider: 'deepseek',
    model: 'deepseek-flash',
    reasoning: 'off',
    attempt: 1,
    outcome: 'accepted',
    errorKind: null,
    httpStatus: null,
    durationMs: 400,
    promptTokens: 1000,
    cachedTokens: 200,
    cacheMissTokens: 800,
    completionTokens: 250,
    reasoningTokens: null,
    retryReason: null,
    schemaIssues: null,
    rejectionsJson: null,
    estCostMicros: 540,
    ...overrides
  };
}

describe('ai-usage-repository queries', () => {
  let dbHandle: TestDatabaseHandle;

  beforeEach(async () => {
    dbHandle = await createTestDatabase();
  });

  afterEach(async () => {
    await dbHandle.close();
  });

  async function seed() {
    await insertAiCall(
      dbHandle.db,
      callRow({
        createdAt: '2026-12-05T09:00:00.000Z',
        applicationId: 'app-1',
        step: 'analyzeJob',
        model: 'deepseek-flash',
        outcome: 'accepted',
        promptTokens: 2000,
        cachedTokens: 500,
        completionTokens: 300,
        estCostMicros: 1000
      })
    );
    await insertAiCall(
      dbHandle.db,
      callRow({
        createdAt: '2026-12-05T11:00:00.000Z',
        applicationId: 'app-1',
        step: 'assessFit',
        provider: 'openai',
        model: 'gpt-6.2-sol',
        reasoning: 'medium',
        outcome: 'retried',
        retryReason: 'invalid_json',
        promptTokens: 3000,
        cachedTokens: 1000,
        completionTokens: 600,
        reasoningTokens: 400,
        estCostMicros: 10100
      })
    );
    await insertAiCall(
      dbHandle.db,
      callRow({
        createdAt: '2026-12-06T14:00:00.000Z',
        applicationId: 'app-2',
        step: 'chatEdit',
        model: 'deepseek-flash',
        outcome: 'failed',
        errorKind: 'rate_limit',
        httpStatus: 429,
        promptTokens: null,
        cachedTokens: null,
        completionTokens: null,
        estCostMicros: null
      })
    );
    await insertAiCall(
      dbHandle.db,
      callRow({
        createdAt: '2026-12-06T15:00:00.000Z',
        applicationId: null,
        step: 'analyzeJob',
        model: 'deepseek-flash',
        outcome: 'aborted',
        promptTokens: null,
        cachedTokens: null,
        completionTokens: null,
        estCostMicros: null
      })
    );
  }

  it('groups seeded rows by model, step, application (including unassigned), and day', async () => {
    await seed();

    const byModel = await summarizeUsage(dbHandle.db, dbHandle.userId, { groupBy: 'model' });
    expect(byModel.totals).toEqual({
      calls: 4,
      failedCalls: 1,
      abortedCalls: 1,
      retriedCalls: 1,
      promptTokens: 5000,
      cachedTokens: 1500,
      completionTokens: 900,
      reasoningTokens: 400,
      estCostMicros: 11100,
      estCostUsd: 0.0111
    });
    expect(byModel.rows.map((r) => [r.key, r.calls, r.estCostMicros])).toEqual([
      ['gpt-6.2-sol', 1, 10100],
      ['deepseek-flash', 3, 1000]
    ]);

    const byStep = await summarizeUsage(dbHandle.db, dbHandle.userId, { groupBy: 'step' });
    expect(byStep.rows.map((r) => [r.key, r.calls, r.failedCalls])).toEqual([
      ['assessFit', 1, 0],
      ['analyzeJob', 2, 0],
      ['chatEdit', 1, 1]
    ]);

    const byApp = await summarizeUsage(dbHandle.db, dbHandle.userId, { groupBy: 'application' });
    expect(byApp.rows.map((r) => [r.key, r.calls, r.abortedCalls])).toEqual([
      ['app-1', 2, 0],
      ['app-2', 1, 0],
      ['unassigned', 1, 1]
    ]);

    const byDay = await summarizeUsage(dbHandle.db, dbHandle.userId, { groupBy: 'day' });
    expect(byDay.rows.map((r) => [r.key, r.calls, r.estCostMicros])).toEqual([
      ['2026-12-05', 2, 11100],
      ['2026-12-06', 2, 0]
    ]);
  });

  it('filters by date range and returns zero totals for an empty range', async () => {
    await seed();

    const singleDay = await summarizeUsage(dbHandle.db, dbHandle.userId, {
      from: '2026-12-05',
      to: '2026-12-05',
      groupBy: 'model'
    });
    expect(singleDay.totals.calls).toBe(2);
    expect(singleDay.totals.estCostMicros).toBe(11100);

    const empty = await summarizeUsage(dbHandle.db, dbHandle.userId, {
      from: '2026-11-01',
      to: '2026-11-30',
      groupBy: 'model'
    });
    expect(empty.rows).toEqual([]);
    expect(empty.totals).toEqual({
      calls: 0,
      failedCalls: 0,
      abortedCalls: 0,
      retriedCalls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      estCostMicros: 0,
      estCostUsd: 0
    });
  });

  it('summarizes usage for a single application', async () => {
    await seed();

    const app1 = await summaryForApplication(dbHandle.db, dbHandle.userId, 'app-1');
    expect(app1.applicationId).toBe('app-1');
    expect(app1.totals.calls).toBe(2);
    expect(app1.totals.estCostMicros).toBe(11100);
    expect(app1.totals.estCostUsd).toBe(0.0111);
    expect(app1.rows).toHaveLength(2);

    const missing = await summaryForApplication(dbHandle.db, dbHandle.userId, 'app-none');
    expect(missing.totals.calls).toBe(0);
    expect(missing.rows).toEqual([]);
  });

  it('computes retry rate, invalid-JSON rate, and rejection counts per step and model when groupBy=step', async () => {
    await insertAiCall(
      dbHandle.db,
      callRow({
        step: 'chatEdit',
        model: 'deepseek-flash',
        outcome: 'retried',
        retryReason: 'rejected_rewrites',
        rejectionsJson: JSON.stringify({ number: 2, evidence: 1 })
      })
    );
    await insertAiCall(
      dbHandle.db,
      callRow({
        step: 'chatEdit',
        model: 'deepseek-flash',
        outcome: 'retried',
        retryReason: 'invalid_json',
        rejectionsJson: JSON.stringify({ number: 1 })
      })
    );
    await insertAiCall(
      dbHandle.db,
      callRow({
        step: 'chatEdit',
        model: 'deepseek-flash',
        outcome: 'accepted'
      })
    );
    await insertAiCall(
      dbHandle.db,
      callRow({
        step: 'chatEdit',
        model: 'deepseek-flash',
        outcome: 'accepted'
      })
    );

    const byStep = await summarizeUsage(dbHandle.db, dbHandle.userId, { groupBy: 'step' });
    expect(byStep.quality).toEqual([
      {
        step: 'chatEdit',
        model: 'deepseek-flash',
        calls: 4,
        retriedCalls: 2,
        invalidJsonCalls: 1,
        retryRate: 0.5,
        invalidJsonRate: 0.25,
        rejections: { number: 3, evidence: 1 }
      }
    ]);
  });

  it('deletes rows older than the retention cut-off while keeping newer rows', async () => {
    await insertAiCall(
      dbHandle.db,
      callRow({ id: 'old-1', createdAt: '2025-11-01T00:00:00.000Z' })
    );
    await insertAiCall(
      dbHandle.db,
      callRow({ id: 'edge-old', createdAt: '2025-11-30T23:59:59.999Z' })
    );
    await insertAiCall(
      dbHandle.db,
      callRow({ id: 'keep-1', createdAt: '2025-12-01T00:00:00.000Z' })
    );
    await insertAiCall(
      dbHandle.db,
      callRow({ id: 'keep-2', createdAt: '2026-12-19T10:00:00.000Z' })
    );

    const purged = await purgeUsageOlderThanMonths(
      dbHandle.db,
      12,
      new Date('2026-12-19T12:00:00.000Z')
    );
    expect(purged).toBe(2);

    const remaining = await summarizeUsage(dbHandle.db, dbHandle.userId, { groupBy: 'model' });
    expect(remaining.totals.calls).toBe(2);

    // The month before March 31 has no day 31, which must not reach into March itself.
    await insertAiCall(
      dbHandle.db,
      callRow({ id: 'this-month', createdAt: '2027-03-01T00:00:00.000Z' })
    );
    const lastDay = new Date('2027-03-31T12:00:00.000Z');
    expect(await purgeUsageOlderThanMonths(dbHandle.db, 1, lastDay)).toBe(2);
    expect((await dbHandle.db.aiCall.findMany()).map(({ id }) => id)).toEqual(['this-month']);

    // Direct repository helper removes everything strictly before cutoffIso.
    expect(await deleteAiCallsOlderThan(dbHandle.db, '2027-03-01T00:00:00.000Z')).toBe(0);
    expect(await deleteAiCallsOlderThan(dbHandle.db, '2027-03-01T00:00:00.001Z')).toBe(1);
  });
});
