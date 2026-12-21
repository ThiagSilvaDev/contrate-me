import type OpenAI from 'openai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobAnalysis } from '@contrate-me/shared';
import { createDatabase, IN_MEMORY_DATABASE_URL, type DatabaseHandle } from '../../db/client.js';
import { listAiCallsByApplication } from '../../repositories/ai-usage-repository.js';
import { withAiContext } from '../../services/ai/ai-context.js';
import { AiService } from '../../services/ai/index.js';
import { AiUsageRecorder } from '../../services/ai-usage-recorder.js';
import { ApplicationService } from '../../services/application-service.js';
import { JobScraperService } from '../../services/scraper/index.js';

const JOB_TEXT =
  'Vaga para Engenheiro Backend Sênior em TypeScript, Node.js e PostgreSQL com foco em APIs.';

const MOCK_ANALYSIS: JobAnalysis = {
  title: 'Engenheiro Backend',
  company: 'Acme',
  location: 'Remoto',
  seniority: 'Sênior',
  summary: 'APIs em Node.js e PostgreSQL.',
  mustHaveRequirements: [{ text: 'Node.js' }],
  niceToHaveRequirements: [],
  eligibility: [],
  keywords: ['Node.js'],
  technologies: ['Node.js'],
  responsibilities: ['Desenvolver APIs']
};

describe('AiUsageRecorder', () => {
  let dbHandle: DatabaseHandle;

  beforeEach(async () => {
    dbHandle = await createDatabase(IN_MEMORY_DATABASE_URL);
  });

  afterEach(async () => {
    await dbHandle.close();
  });

  it('persists a row with context ids, token counts, and estimated cost', async () => {
    const recorder = new AiUsageRecorder({
      db: dbHandle.db,
      now: () => new Date('2026-12-19T12:00:00.000Z')
    });

    withAiContext({ applicationId: 'app-1', chatMessageId: 'msg-1' }, () => {
      recorder.record({
        step: 'analyzeJob',
        provider: 'deepseek',
        model: 'deepseek-flash',
        reasoning: 'off',
        attempt: 1,
        outcome: 'accepted',
        durationMs: 345,
        promptTokens: 6000,
        cachedTokens: 5000,
        cacheMissTokens: 1000,
        completionTokens: 500
      });
    });

    await recorder.flush();
    const rows = await listAiCallsByApplication(dbHandle.db, 'app-1');
    expect(rows).toEqual([
      expect.objectContaining({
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
        durationMs: 345,
        promptTokens: 6000,
        cachedTokens: 5000,
        cacheMissTokens: 1000,
        completionTokens: 500,
        estCostMicros: 930
      })
    ]);
  });

  it('logs a warning and swallows insert errors so AI steps never fail', async () => {
    const logWarn = vi.fn();
    const insertError = new Error('database busy');
    const recorder = new AiUsageRecorder({
      db: dbHandle.db,
      logWarn,
      insert: vi.fn().mockRejectedValue(insertError)
    });

    expect(() =>
      recorder.record({
        step: 'chatEdit',
        provider: 'openai',
        model: 'gpt-6.2-sol',
        reasoning: 'high',
        attempt: 1,
        outcome: 'failed',
        errorKind: 'timeout',
        durationMs: 5000
      })
    ).not.toThrow();

    await recorder.flush();
    expect(logWarn).toHaveBeenCalledWith(insertError, 'Failed to record AI call usage');
  });

  it('records the analysis call under the id of the application created by createAndAnalyze', async () => {
    const recorder = new AiUsageRecorder({ db: dbHandle.db });
    const create = vi.fn().mockResolvedValue({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(MOCK_ANALYSIS) } }],
      usage: {
        prompt_tokens: 1000,
        completion_tokens: 200,
        total_tokens: 1200,
        prompt_cache_hit_tokens: 0,
        prompt_cache_miss_tokens: 1000
      }
    });
    const ai = new AiService({
      getApiKey: () => 'sk-test',
      baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
      clientFactory: () =>
        ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>,
      logUsage: (usage) => recorder.record(usage)
    });
    const applications = new ApplicationService({
      db: dbHandle.db,
      config: {
        port: 0,
        host: '127.0.0.1',
        databaseUrl: IN_MEMORY_DATABASE_URL,
        artifactsDir: '/tmp/contrate-me-test',
        deepseekApiKey: 'sk-test',
        deepseekBaseUrl: 'https://api.deepseek.com',
        openaiApiKey: '',
        openaiBaseUrl: 'https://api.openai.com/v1',
        deepseekDefaultModel: 'deepseek-flash',
        deepseekDefaultReasoning: 'off'
      },
      scraper: new JobScraperService(),
      ai
    });

    const created = await applications.createAndAnalyze({ jobUrl: '', rawJobText: JOB_TEXT });
    await recorder.flush();

    const rows = await listAiCallsByApplication(dbHandle.db, created.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      applicationId: created.id,
      step: 'analyzeJob',
      model: 'deepseek-flash',
      outcome: 'accepted',
      promptTokens: 1000,
      completionTokens: 200,
      estCostMicros: 540
    });
  });
});
