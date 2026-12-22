import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ApplicationUsageSummarySchema, UsageSummarySchema } from '@contrate-me/shared';
import { buildApp } from '../../app.js';
import { CodeInbox, signIn } from '../../dev/sign-in.js';
import { insertAiCall } from '../../repositories/ai-usage-repository.js';
import {
  createTestApp,
  createTestDatabase,
  TEST_ADMIN_EMAIL,
  type TestAppContext
} from '../test-helpers.js';

describe('usage routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  it('returns grouped usage summary and validates query parameters', async () => {
    await insertAiCall(ctx.db, {
      id: crypto.randomUUID(),
      userId: ctx.userId,
      createdAt: '2026-12-10T10:00:00.000Z',
      applicationId: 'app-1',
      chatMessageId: 'msg-1',
      step: 'analyzeJob',
      provider: 'deepseek',
      model: 'deepseek-flash',
      reasoning: 'off',
      attempt: 1,
      outcome: 'accepted',
      durationMs: 300,
      promptTokens: 1000,
      cachedTokens: 0,
      cacheMissTokens: 1000,
      completionTokens: 200,
      estCostMicros: 540
    });
    await insertAiCall(ctx.db, {
      id: crypto.randomUUID(),
      userId: ctx.userId,
      createdAt: '2026-12-12T10:00:00.000Z',
      applicationId: 'app-2',
      chatMessageId: null,
      step: 'assessFit',
      provider: 'openai',
      model: 'gpt-6.2-sol',
      reasoning: 'medium',
      attempt: 1,
      outcome: 'failed',
      errorKind: 'timeout',
      durationMs: 4000,
      estCostMicros: null
    });

    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/usage?from=2026-12-01&to=2026-12-31&groupBy=model'
    });
    expect(res.statusCode).toBe(200);
    const parsed = UsageSummarySchema.parse(res.json());
    expect(parsed.groupBy).toBe('model');
    expect(parsed.totals.calls).toBe(2);
    expect(parsed.totals.failedCalls).toBe(1);
    expect(parsed.totals.estCostMicros).toBe(540);
    expect(parsed.rows).toHaveLength(2);
  });

  it('returns 400 for invalid date ranges or unknown groupBy', async () => {
    const inverted = await ctx.app.inject({
      method: 'GET',
      url: '/api/usage?from=2026-12-20&to=2026-12-01'
    });
    expect(inverted.statusCode).toBe(400);

    const badDate = await ctx.app.inject({
      method: 'GET',
      url: '/api/usage?from=not-a-date'
    });
    expect(badDate.statusCode).toBe(400);

    const badGroup = await ctx.app.inject({
      method: 'GET',
      url: '/api/usage?groupBy=provider'
    });
    expect(badGroup.statusCode).toBe(400);
  });

  it('returns per-application usage summary on GET /api/applications/:id/usage', async () => {
    await insertAiCall(ctx.db, {
      id: crypto.randomUUID(),
      userId: ctx.userId,
      createdAt: '2026-12-10T10:00:00.000Z',
      applicationId: 'app-42',
      step: 'proposeTailoring',
      provider: 'openai',
      model: 'gpt-6.2-sol',
      reasoning: 'high',
      attempt: 1,
      outcome: 'accepted',
      durationMs: 2200,
      promptTokens: 5000,
      cachedTokens: 1000,
      completionTokens: 1000,
      estCostMicros: 18100
    });

    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/applications/app-42/usage'
    });
    expect(res.statusCode).toBe(200);
    const parsed = ApplicationUsageSummarySchema.parse(res.json());
    expect(parsed.applicationId).toBe('app-42');
    expect(parsed.totals.calls).toBe(1);
    expect(parsed.totals.estCostMicros).toBe(18100);
    expect(parsed.totals.estCostUsd).toBe(0.0181);
  });

  it('purges expired ai_calls rows during startup onReady using aiUsageRetentionMonths', async () => {
    const dbHandle = await createTestDatabase();
    let built: Awaited<ReturnType<typeof buildApp>> | undefined;
    try {
      await insertAiCall(dbHandle.db, {
        id: crypto.randomUUID(),
        userId: dbHandle.userId,
        createdAt: '2020-01-01T00:00:00.000Z',
        step: 'analyzeJob',
        provider: 'deepseek',
        model: 'deepseek-flash',
        reasoning: 'off',
        attempt: 1,
        transportAttempt: 1,
        outcome: 'accepted',
        durationMs: 200,
        estCostMicros: 100
      });
      await insertAiCall(dbHandle.db, {
        id: crypto.randomUUID(),
        userId: dbHandle.userId,
        createdAt: new Date().toISOString(),
        step: 'analyzeJob',
        provider: 'deepseek',
        model: 'deepseek-flash',
        reasoning: 'off',
        attempt: 1,
        transportAttempt: 1,
        outcome: 'accepted',
        durationMs: 200,
        estCostMicros: 150
      });

      const inbox = new CodeInbox();
      built = await buildApp({
        dbHandle,
        email: inbox,
        config: { ...ctx.config, databaseUrl: dbHandle.url, aiUsageRetentionMonths: 6 }
      });
      await built.app.ready();
      const client = await signIn(built.app, inbox, {
        email: TEST_ADMIN_EMAIL,
        appUrl: ctx.config.auth.appUrl
      });
      const res = await client.inject({ method: 'GET', url: '/api/usage' });
      expect(res.statusCode).toBe(200);
      expect(res.json().totals.calls).toBe(1);
      expect(res.json().totals.estCostMicros).toBe(150);
    } finally {
      if (built) {
        await built.app.close();
      } else {
        await dbHandle.close();
      }
    }
  });
});
