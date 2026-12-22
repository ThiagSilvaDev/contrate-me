import crypto from 'node:crypto';
import type OpenAI from 'openai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelChoice } from '@contrate-me/shared';
import { HttpError } from '../../lib/http-error.js';
import { grantAccess, updateAccess } from '../../repositories/access-repository.js';
import { insertAiCall } from '../../repositories/ai-usage-repository.js';
import { updateAdminSettings } from '../../repositories/settings-repository.js';
import {
  AiBudgetGuard,
  BUDGET_CACHE_TTL_MS,
  BUDGET_EXCEEDED_CODE,
  BUDGET_EXCEEDED_MESSAGE,
  USER_LIMIT_EXCEEDED_MESSAGE
} from '../../services/ai/budget-guard.js';
import { AiService } from '../../services/ai/index.js';
import { createTestDatabase, type TestDatabaseHandle } from '../test-helpers.js';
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

  it('never queries ai_calls when no monthly budget is configured', async () => {
    const sumSpend = vi.fn().mockResolvedValue(999_999_999);
    const guard = new AiBudgetGuard({ db: dbHandle.db, sumSpend });

    await expect(guard.check(dbHandle.userId)).resolves.toBeNull();
    expect(sumSpend).not.toHaveBeenCalled();
  });

  it('passes silently under 80%, warns at 80%, and throws 402 BUDGET_EXCEEDED at 100%', async () => {
    const now = () => new Date('2026-12-19T12:00:00.000Z');
    const onWarning = vi.fn();
    await updateAdminSettings(dbHandle.db, { monthlyBudgetUsd: 1 });
    // Previous month spend must not count against December.
    await seedSpend(5_000_000, '2026-11-28T10:00:00.000Z');
    await seedSpend(500_000);

    const guard = new AiBudgetGuard({ db: dbHandle.db, now, onWarning });
    const under = await guard.check(dbHandle.userId);
    expect(under).toMatchObject({ warning: false, spentMicros: 500_000, limitMicros: 1_000_000 });
    expect(onWarning).not.toHaveBeenCalled();

    await seedSpend(300_000);
    guard.invalidate();
    const warned = await guard.check(dbHandle.userId);
    expect(warned).toMatchObject({ warning: true, spentMicros: 800_000, limitMicros: 1_000_000 });
    expect(onWarning).toHaveBeenCalledTimes(1);

    await seedSpend(200_000);
    guard.invalidate();
    const err = await guard.check(dbHandle.userId).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({
      statusCode: 402,
      code: BUDGET_EXCEEDED_CODE,
      retryable: false
    });
    expect((err as HttpError).message).toBe(BUDGET_EXCEEDED_MESSAGE);
  });

  it('caches monthly spend for 30 seconds and blocks provider calls inside AiService', async () => {
    let clock = Date.parse('2026-12-19T12:00:00.000Z');
    const sumSpend = vi.fn().mockResolvedValueOnce(100_000).mockResolvedValueOnce(1_000_000);
    await updateAdminSettings(dbHandle.db, { monthlyBudgetUsd: 1 });
    const guard = new AiBudgetGuard({
      db: dbHandle.db,
      now: () => new Date(clock),
      sumSpend
    });

    const create = vi.fn().mockResolvedValue(completion(mockJobAnalysis));
    const ai = new AiService({
      getApiKey: () => 'sk-test',
      baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
      clientFactory: () =>
        ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>,
      checkBudget: () => guard.check(dbHandle.userId)
    });

    await ai.analyzeJob('Vaga 1', FLASH);
    clock += BUDGET_CACHE_TTL_MS - 1;
    await ai.analyzeJob('Vaga 2', FLASH);
    expect(sumSpend).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(2);

    clock += 1;
    await expect(ai.analyzeJob('Vaga 3', FLASH)).rejects.toMatchObject({
      statusCode: 402,
      code: BUDGET_EXCEEDED_CODE
    });
    expect(sumSpend).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledTimes(2);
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
      guard.invalidate();
      expect(await guard.check(GUEST)).toMatchObject({ scope: 'user', ratio: 0.8, warning: true });
      expect(onWarning).toHaveBeenCalledWith(expect.objectContaining({ scope: 'user' }));

      await seedSpend(200_000, undefined, GUEST);
      guard.invalidate();
      await expect(guard.check(GUEST)).rejects.toMatchObject({
        statusCode: 402,
        code: BUDGET_EXCEEDED_CODE,
        message: USER_LIMIT_EXCEEDED_MESSAGE
      });
      // Marina has no limit of her own and goes on.
      await expect(guard.check(dbHandle.userId)).resolves.toBeNull();
    });

    it('also blocks everyone at the app-wide budget, whatever their own limit', async () => {
      await updateAdminSettings(dbHandle.db, { monthlyBudgetUsd: 2 });
      await seedSpend(1_700_000);
      const guard = new AiBudgetGuard({ db: dbHandle.db, now });
      expect(await guard.check(GUEST)).toMatchObject({ scope: 'app', warning: true });
      await seedSpend(300_000);
      guard.invalidate();
      await expect(guard.check(GUEST)).rejects.toMatchObject({ message: BUDGET_EXCEEDED_MESSAGE });
    });

    it('refuses a call nobody answers for', async () => {
      const guard = new AiBudgetGuard({ db: dbHandle.db, now });
      await expect(guard.check(undefined)).rejects.toThrow('without a user');
    });
  });
});
