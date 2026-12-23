import crypto from 'node:crypto';
import type OpenAI from 'openai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelChoice } from '@contrate-me/shared';
import { HttpError } from '../../lib/http-error.js';
import { grantAccess, revokeAccess, updateAccess } from '../../repositories/access-repository.js';
import { insertAiCall } from '../../repositories/ai-usage-repository.js';
import { updateAdminSettings } from '../../repositories/settings-repository.js';
import {
  AiBudgetGuard,
  BUDGET_EXCEEDED_CODE,
  BUDGET_EXCEEDED_MESSAGE,
  MAX_PARALLEL_STEPS,
  USER_LIMIT_EXCEEDED_MESSAGE
} from '../../services/ai/budget-guard.js';
import { withAiContext } from '../../services/ai/ai-context.js';
import { AiService } from '../../services/ai/index.js';
import { requestSignal } from '../../services/ai/request-signal.js';
import { AiUsageRecorder } from '../../services/ai-usage-recorder.js';
import { createTestDatabase, testConfig, type TestDatabaseHandle } from '../test-helpers.js';
import { completion, mockJobAnalysis } from './ai-fixtures.js';

const FLASH: ModelChoice = { model: 'deepseek-flash', reasoning: 'off' };

describe('AiBudgetGuard', () => {
  let dbHandle: TestDatabaseHandle;

  beforeEach(async () => {
    dbHandle = await createTestDatabase();
  });

  afterEach(async () => {
    await dbHandle.close();
  });

  async function seedSpend(
    estCostMicros: number,
    createdAt = '2026-12-10T10:00:00.000Z',
    userId = dbHandle.userId
  ) {
    await insertAiCall(dbHandle.db, {
      id: crypto.randomUUID(),
      userId,
      createdAt,
      step: 'analyzeJob',
      provider: 'deepseek',
      model: 'deepseek-flash',
      reasoning: 'off',
      attempt: 1,
      transportAttempt: 1,
      outcome: 'accepted',
      durationMs: 250,
      estCostMicros
    });
  }

  it('refuses someone who was removed while their requests were waiting', async () => {
    const email = 'guest@example.com';
    const guest = await grantAccess(dbHandle.db, email, 'member');
    await dbHandle.db.user.create({ data: { id: 'removed-user', email, name: '' } });
    const guard = new AiBudgetGuard({ db: dbHandle.db });
    await expect(guard.check('removed-user')).resolves.toMatchObject({ warning: false });

    await revokeAccess(dbHandle.db, guest);
    await expect(guard.check('removed-user')).rejects.toMatchObject({ statusCode: 403 });
  });

  it('never queries ai_calls when no monthly budget is configured', async () => {
    const sumSpend = vi.fn().mockResolvedValue(999_999_999);
    const guard = new AiBudgetGuard({ db: dbHandle.db, sumSpend });

    await expect(guard.check(dbHandle.userId)).resolves.toBeNull();
    expect(sumSpend).not.toHaveBeenCalled();
  });

  it('passes silently under 80%, warns at 80%, and throws 402 BUDGET_EXCEEDED at 100%', async () => {
    const now = () => new Date('2026-12-19T12:00:00.000Z');
    const onWarning = vi.fn();
    await updateAdminSettings(dbHandle.db, testConfig(), { monthlyBudgetUsd: 1 });
    // Previous month spend must not count against December.
    await seedSpend(5_000_000, '2026-11-28T10:00:00.000Z');
    await seedSpend(500_000);

    const guard = new AiBudgetGuard({ db: dbHandle.db, now, onWarning });
    const under = await guard.check(dbHandle.userId);
    expect(under).toMatchObject({ warning: false, spentMicros: 500_000, limitMicros: 1_000_000 });
    expect(onWarning).not.toHaveBeenCalled();

    await seedSpend(300_000);
    const warned = await guard.check(dbHandle.userId);
    expect(warned).toMatchObject({ warning: true, spentMicros: 800_000, limitMicros: 1_000_000 });
    expect(onWarning).toHaveBeenCalledTimes(1);

    await seedSpend(200_000);
    const err = await guard.check(dbHandle.userId).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({
      statusCode: 402,
      code: BUDGET_EXCEEDED_CODE,
      retryable: false
    });
    expect((err as HttpError).message).toBe(BUDGET_EXCEEDED_MESSAGE);
  });

  describe('around the calls of AiService', () => {
    /** Half a dollar of DeepSeek input. */
    const HALF_DOLLAR = { prompt_tokens: 1_666_667, completion_tokens: 0, total_tokens: 1_666_667 };

    /** The service with its limits and records connected as the app does it. */
    function limitedService(create: ReturnType<typeof vi.fn>, insert = insertAiCall) {
      const { db, userId } = dbHandle;
      const recorder = new AiUsageRecorder({ db, insert });
      const guard = new AiBudgetGuard({ db, settleSpend: () => recorder.flush() });
      const ai = new AiService({
        getApiKey: () => 'sk-test',
        baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
        clientFactory: () =>
          ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>,
        logUsage: (usage) => recorder.record(usage),
        checkBudget: () => guard.check(userId),
        runStep: (step) => guard.runStep(userId, step, requestSignal.getStore())
      });
      return {
        recorder,
        analyze: (signal = new AbortController().signal) =>
          requestSignal.run(signal, () =>
            withAiContext({ userId }, () => ai.analyzeJob('Vaga', FLASH))
          )
      };
    }

    const answerAfter = (ms: number) => async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return { ...completion(mockJobAnalysis), usage: HALF_DOLLAR };
    };

    it('counts each call before the next one, however close together they are', async () => {
      await updateAdminSettings(dbHandle.db, testConfig(), { monthlyBudgetUsd: 1 });
      const create = vi.fn(answerAfter(0));
      // The answer does not wait for its cost to be stored.
      const { analyze } = limitedService(create, async (...row) => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        await insertAiCall(...row);
      });
      await analyze();
      await analyze();
      await expect(analyze()).rejects.toMatchObject({
        statusCode: 402,
        code: BUDGET_EXCEEDED_CODE
      });
      expect(create).toHaveBeenCalledTimes(2);
    });

    it('lets calls made all at once pass the cap by no more than the ones already running', async () => {
      await updateAdminSettings(dbHandle.db, testConfig(), { monthlyBudgetUsd: 1 });
      const create = vi.fn(answerAfter(20));
      const { analyze } = limitedService(create);
      const results = await Promise.allSettled(Array.from({ length: 30 }, () => analyze()));
      // Two calls reach the cap; up to two others were already running beside the second.
      const made = results.filter(({ status }) => status === 'fulfilled').length;
      expect(made).toBeGreaterThanOrEqual(2);
      expect(made).toBeLessThanOrEqual(1 + MAX_PARALLEL_STEPS);
      expect(create).toHaveBeenCalledTimes(made);
    });

    it('lets a person stop waiting for a place', async () => {
      const create = vi.fn(answerAfter(50));
      const { analyze } = limitedService(create);
      const running = Array.from({ length: MAX_PARALLEL_STEPS }, () => analyze());
      const controller = new AbortController();
      const waiting = analyze(controller.signal);
      controller.abort(new Error('Parado pelo usuário'));
      await expect(waiting).rejects.toThrow('Parado pelo usuário');
      await Promise.all(running);
      await analyze();
      expect(create).toHaveBeenCalledTimes(MAX_PARALLEL_STEPS + 1);
    });

    it('charges an estimate for a request that was stopped, which providers do not report', async () => {
      const controller = new AbortController();
      const create = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        controller.abort(new Error('Parado pelo usuário'));
        throw controller.signal.reason;
      });
      const { analyze, recorder } = limitedService(create);
      await expect(analyze(controller.signal)).rejects.toThrow('Parado pelo usuário');
      await recorder.flush();
      const [call] = await dbHandle.db.aiCall.findMany();
      expect(call).toMatchObject({
        outcome: 'aborted',
        promptTokens: null,
        completionTokens: null
      });
      expect(call!.estCostMicros).toBeGreaterThan(0);
    });
  });

  describe('with a limit per person', () => {
    const now = () => new Date('2026-12-19T12:00:00.000Z');
    const GUEST = 'user-bruno';

    beforeEach(async () => {
      const email = 'bruno@exemplo.com';
      const { id } = await grantAccess(dbHandle.db, email, 'member');
      await updateAccess(dbHandle.db, id, { limit: { kind: 'custom', usd: 1 } });
      await dbHandle.db.user.create({ data: { id: GUEST, email, name: '' } });
    });

    it('warns at 80% and blocks at 100% of the own spend of the UTC month', async () => {
      const onWarning = vi.fn();
      const guard = new AiBudgetGuard({ db: dbHandle.db, now, onWarning });
      // Neither another month nor another person counts.
      await seedSpend(5_000_000, '2026-11-30T23:59:59.999Z', GUEST);
      await seedSpend(5_000_000, '2026-12-02T10:00:00.000Z');
      await seedSpend(790_000, '2026-12-01T00:00:00.000Z', GUEST);
      expect(await guard.check(GUEST)).toMatchObject({ scope: 'user', warning: false });
      expect(onWarning).not.toHaveBeenCalled();

      await seedSpend(10_000, undefined, GUEST);
      expect(await guard.check(GUEST)).toMatchObject({ scope: 'user', ratio: 0.8, warning: true });
      expect(onWarning).toHaveBeenCalledWith(expect.objectContaining({ scope: 'user' }));

      await seedSpend(200_000, undefined, GUEST);
      await expect(guard.check(GUEST)).rejects.toMatchObject({
        statusCode: 402,
        code: BUDGET_EXCEEDED_CODE,
        message: USER_LIMIT_EXCEEDED_MESSAGE
      });
      // Marina has no limit of her own and goes on.
      await expect(guard.check(dbHandle.userId)).resolves.toBeNull();
    });

    it('also blocks everyone at the app-wide budget, whatever their own limit', async () => {
      await updateAdminSettings(dbHandle.db, testConfig(), { monthlyBudgetUsd: 2 });
      await seedSpend(1_700_000);
      const guard = new AiBudgetGuard({ db: dbHandle.db, now });
      expect(await guard.check(GUEST)).toMatchObject({ scope: 'app', warning: true });
      await seedSpend(300_000);
      await expect(guard.check(GUEST)).rejects.toMatchObject({ message: BUDGET_EXCEEDED_MESSAGE });
    });

    it('refuses a call nobody answers for', async () => {
      const guard = new AiBudgetGuard({ db: dbHandle.db, now });
      await expect(guard.check(undefined)).rejects.toThrow('without a user');
    });
  });
});
