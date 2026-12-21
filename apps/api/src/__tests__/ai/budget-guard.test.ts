import crypto from 'node:crypto';
import type OpenAI from 'openai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelChoice } from '@contrate-me/shared';
import { HttpError } from '../../lib/http-error.js';
import { insertAiCall } from '../../repositories/ai-usage-repository.js';
import { updateSettings } from '../../repositories/settings-repository.js';
import {
  AiBudgetGuard,
  BUDGET_CACHE_TTL_MS,
  BUDGET_EXCEEDED_CODE
} from '../../services/ai/budget-guard.js';
import { AiService } from '../../services/ai/index.js';
import { createTestDatabase, type TestDatabaseHandle } from '../test-helpers.js';
import { completion, mockJobAnalysis } from './ai-fixtures.js';

const FLASH: ModelChoice = { model: 'deepseek-flash', reasoning: 'off' };

function testConfig(databaseUrl: string) {
  return {
    port: 0,
    host: '127.0.0.1',
    databaseUrl,
    artifactsDir: '/tmp/contrate-me-test',
    deepseekApiKey: 'sk-test',
    deepseekBaseUrl: 'https://api.deepseek.com',
    openaiApiKey: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    deepseekDefaultModel: 'deepseek-flash' as const,
    deepseekDefaultReasoning: 'off' as const
  };
}

describe('AiBudgetGuard', () => {
  let dbHandle: TestDatabaseHandle;

  beforeEach(async () => {
    dbHandle = await createTestDatabase();
  });

  afterEach(async () => {
    await dbHandle.close();
  });

  async function seedSpend(estCostMicros: number, createdAt = '2026-12-10T10:00:00.000Z') {
    await insertAiCall(dbHandle.db, {
      id: crypto.randomUUID(),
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

    await expect(guard.check()).resolves.toBeNull();
    expect(sumSpend).not.toHaveBeenCalled();
  });

  it('passes silently under 80%, warns at 80%, and throws 402 BUDGET_EXCEEDED at 100%', async () => {
    const now = () => new Date('2026-12-19T12:00:00.000Z');
    const onWarning = vi.fn();
    await updateSettings(dbHandle.db, testConfig(dbHandle.url), { monthlyBudgetUsd: 1 });
    // Previous month spend must not count against December.
    await seedSpend(5_000_000, '2026-11-28T10:00:00.000Z');
    await seedSpend(500_000);

    const guard = new AiBudgetGuard({ db: dbHandle.db, now, onWarning });
    const under = await guard.check();
    expect(under).toMatchObject({ warning: false, spentMicros: 500_000, limitMicros: 1_000_000 });
    expect(onWarning).not.toHaveBeenCalled();

    await seedSpend(300_000);
    guard.invalidate();
    const warned = await guard.check();
    expect(warned).toMatchObject({ warning: true, spentMicros: 800_000, limitMicros: 1_000_000 });
    expect(onWarning).toHaveBeenCalledTimes(1);

    await seedSpend(200_000);
    guard.invalidate();
    const err = await guard.check().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({
      statusCode: 402,
      code: BUDGET_EXCEEDED_CODE,
      retryable: false
    });
    expect((err as HttpError).message).toContain('Configurações');
  });

  it('caches monthly spend for 30 seconds and blocks provider calls inside AiService', async () => {
    let clock = Date.parse('2026-12-19T12:00:00.000Z');
    const sumSpend = vi.fn().mockResolvedValueOnce(100_000).mockResolvedValueOnce(1_000_000);
    await updateSettings(dbHandle.db, testConfig(dbHandle.url), { monthlyBudgetUsd: 1 });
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
      checkBudget: () => guard.check()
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
});
