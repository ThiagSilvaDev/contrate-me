import { afterEach, describe, expect, it, vi } from 'vitest';
import OpenAI from 'openai';
import type { JobAnalysis, ModelChoice } from '@contrate-me/shared';
import { basePlan, AiService } from '../../services/ai/index.js';
import { countRejections, tokenUsage } from '../../services/ai/ai-usage.js';
import { requestSignal } from '../../services/ai/request-signal.js';
import { HttpError } from '../../lib/http-error.js';
import { buildProfile } from '../fixtures.js';

const FLASH: ModelChoice = { model: 'deepseek-flash', reasoning: 'off' };

const jobAnalysis: JobAnalysis = {
  title: 'Backend Engineer',
  company: 'Acme',
  location: 'Remoto',
  seniority: 'Pleno',
  summary: 'API em Node.js.',
  mustHaveRequirements: [{ text: 'Node.js' }],
  niceToHaveRequirements: [],
  keywords: ['Node.js'],
  technologies: ['Node.js'],
  eligibility: [],
  responsibilities: ['Desenvolver APIs']
};

const profile = buildProfile({
  basics: {
    fullName: 'Ana Costa',
    headline: 'Desenvolvedora Backend',
    email: 'ana@example.com',
    location: 'SP',
    summary: 'Desenvolvedora Node.js com 4 anos de experiência.'
  }
});

type Completion = {
  choices: { finish_reason: string; message: { content: string } }[];
  usage?: Record<string, unknown>;
};

function completion(value: unknown, finishReason = 'stop'): Completion {
  return {
    choices: [
      {
        finish_reason: finishReason,
        message: { content: typeof value === 'string' ? value : JSON.stringify(value) }
      }
    ]
  };
}

/** A service whose model answers with `responses` in order and whose usage log is recorded. */
function loggedService(...responses: (Completion | Error)[]) {
  const create = vi.fn();
  for (const response of responses) {
    if (response instanceof Error) create.mockRejectedValueOnce(response);
    else create.mockResolvedValueOnce(response);
  }
  const logUsage = vi.fn();
  const service = new AiService({
    getApiKey: () => 'sk-test',
    baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
    clientFactory: () => ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>,
    logUsage
  });
  return { service, create, logUsage, logged: () => logUsage.mock.calls.map(([usage]) => usage) };
}

const chatEdit = (service: AiService, message: string) =>
  service.chatEdit(
    {
      profile,
      jobAnalysis,
      fit: null,
      questions: [],
      conversation: [],
      references: [],
      plan: basePlan(profile),
      message
    },
    FLASH
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe('tokenUsage', () => {
  it('records nothing when the provider sent no usage', () => {
    expect(tokenUsage(undefined)).toEqual({});
  });

  it('prefers the standard cached-token field over the DeepSeek cache-hit field', () => {
    const usage = {
      prompt_tokens: 500,
      completion_tokens: 120,
      total_tokens: 620,
      prompt_tokens_details: { cached_tokens: 256 },
      prompt_cache_hit_tokens: 999
    } as OpenAI.CompletionUsage;
    expect(tokenUsage(usage)).toEqual({
      promptTokens: 500,
      cachedTokens: 256,
      completionTokens: 120,
      reasoningTokens: undefined
    });
  });

  it('records the DeepSeek cache hits and misses', () => {
    const usage = {
      prompt_tokens: 500,
      completion_tokens: 120,
      total_tokens: 620,
      prompt_cache_hit_tokens: 384,
      prompt_cache_miss_tokens: 116
    } as OpenAI.CompletionUsage;
    expect(tokenUsage(usage)).toMatchObject({ cachedTokens: 384, cacheMissTokens: 116 });
  });

  it('leaves cached and reasoning tokens unset when the provider does not report them', () => {
    const usage: OpenAI.CompletionUsage = {
      prompt_tokens: 10,
      completion_tokens: 5,
      total_tokens: 15
    };
    expect(tokenUsage(usage)).toMatchObject({
      promptTokens: 10,
      completionTokens: 5,
      cachedTokens: undefined,
      reasoningTokens: undefined
    });
  });
});

describe('countRejections', () => {
  it('counts the discarded rewrites per reason', () => {
    expect(
      countRejections([
        { id: 'summary', reason: 'number', values: ['10'] },
        { id: 'b-1', reason: 'number', values: ['30%'] },
        { id: 'b-2', reason: 'evidence', allowedIds: [] },
        { id: 'b-3', reason: 'length', limit: 300 }
      ])
    ).toEqual({ number: 2, evidence: 1, length: 1 });
  });

  it('records no reasons when nothing was discarded', () => {
    expect(countRejections([])).toEqual({});
  });
});

describe('AI usage log', () => {
  it('logs one entry without a retry reason when the first answer is accepted', async () => {
    const { service, logged } = loggedService({
      ...completion(jobAnalysis),
      usage: {
        prompt_tokens: 300,
        completion_tokens: 80,
        total_tokens: 380,
        prompt_tokens_details: { cached_tokens: 128 }
      }
    });
    await service.analyzeJob('Vaga em Node.js', FLASH);
    expect(logged()).toEqual([
      {
        step: 'analyzeJob',
        provider: 'deepseek',
        ...FLASH,
        attempt: 1,
        transportAttempt: 1,
        outcome: 'accepted',
        durationMs: expect.any(Number),
        promptTokens: 300,
        cachedTokens: 128,
        completionTokens: 80,
        reasoningTokens: undefined
      }
    ]);
  });

  it('logs the duration of each call in whole milliseconds', async () => {
    const clock = [1000, 1234.6];
    vi.spyOn(performance, 'now').mockImplementation(() => clock.shift() ?? 0);
    const { service, logged } = loggedService(completion(jobAnalysis));
    await service.analyzeJob('Vaga em Node.js', FLASH);
    expect(logged()[0].durationMs).toBe(235);
  });

  it('logs both attempts with their failure reasons when the step fails after the retry', async () => {
    const { service, logged } = loggedService(completion(jobAnalysis, 'length'), completion('   '));
    await expect(service.analyzeJob('Vaga em Node.js', FLASH)).rejects.toThrow(
      /não retornou JSON válido após retry/
    );
    expect(logged()).toEqual([
      expect.objectContaining({
        step: 'analyzeJob',
        provider: 'deepseek',
        attempt: 1,
        outcome: 'retried',
        retryReason: 'truncated'
      }),
      expect.objectContaining({
        step: 'analyzeJob',
        provider: 'deepseek',
        attempt: 2,
        outcome: 'failed',
        retryReason: 'empty'
      })
    ]);
  });

  it('logs schema issues only for schema failures', async () => {
    const { service, logged } = loggedService(completion('not json'), completion(jobAnalysis));
    await service.analyzeJob('Vaga em Node.js', FLASH);
    const [failed, accepted] = logged();
    expect(failed).toMatchObject({ attempt: 1, outcome: 'retried', retryReason: 'invalid_json' });
    expect(failed).not.toHaveProperty('schemaIssues');
    expect(accepted).toMatchObject({ attempt: 2, outcome: 'accepted' });
    expect(accepted).not.toHaveProperty('retryReason');
  });

  it('logs the failed improvement retry while keeping the first valid answer', async () => {
    const { service, logged } = loggedService(
      completion({
        action: 'edit',
        reply: 'Pronto.',
        summary: { proposed: 'Tenho 10 anos.', evidenceIds: ['default-profile'] }
      }),
      completion('not json')
    );
    const result = await chatEdit(service, 'Reescreva o resumo.');
    expect(result.action).toBe('edit');
    expect(logged()).toEqual([
      expect.objectContaining({
        step: 'chatEdit',
        provider: 'deepseek',
        attempt: 1,
        outcome: 'retried',
        retryReason: 'rejected_rewrites',
        rejections: { number: 1 }
      }),
      expect.objectContaining({
        step: 'chatEdit',
        provider: 'deepseek',
        attempt: 2,
        outcome: 'failed',
        retryReason: 'invalid_json'
      })
    ]);
  });

  it.each([['the provider fails', new OpenAI.APIError(400, undefined, 'no', undefined)]])(
    'keeps the first valid answer when %s during the improvement',
    async (_name, error) => {
      const { service, create } = loggedService(
        completion({
          action: 'edit',
          reply: 'Pronto.',
          summary: { proposed: 'Tenho 10 anos.', evidenceIds: ['default-profile'] }
        }),
        error
      );
      const result = await chatEdit(service, 'Reescreva o resumo.');
      expect(result).toMatchObject({ action: 'edit', reply: 'Pronto.' });
      expect(create).toHaveBeenCalledTimes(2);
    }
  );

  it('keeps the first valid answer when the budget ends before the improvement', async () => {
    const create = vi.fn().mockResolvedValue(
      completion({
        action: 'edit',
        reply: 'Pronto.',
        summary: { proposed: 'Tenho 10 anos.', evidenceIds: ['default-profile'] }
      })
    );
    const service = new AiService({
      getApiKey: () => 'sk-test',
      baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
      clientFactory: () =>
        ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>,
      checkBudget: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new HttpError(402, 'Limite atingido.'))
    });
    const result = await chatEdit(service, 'Reescreva o resumo.');
    expect(result).toMatchObject({ action: 'edit', reply: 'Pronto.' });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('refuses a prompt too large to send, before spending anything', async () => {
    const { service, create } = loggedService(completion({}));
    const huge = { ...profile, basics: { ...profile.basics, summary: 'x'.repeat(200_000) } };
    await expect(service.assessFit(huge, jobAnalysis, FLASH)).rejects.toMatchObject({
      statusCode: 413,
      code: 'PROMPT_TOO_LARGE'
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('logs an aborted record when the request signal cancels the call', async () => {
    const controller = new AbortController();
    const create = vi.fn(
      () =>
        new Promise((_resolve, reject) => {
          controller.signal.addEventListener('abort', () => reject(controller.signal.reason), {
            once: true
          });
        })
    );
    const logUsage = vi.fn();
    const service = new AiService({
      getApiKey: () => 'sk-test',
      baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
      clientFactory: () =>
        ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>,
      logUsage
    });

    const pending = requestSignal.run(controller.signal, () =>
      service.analyzeJob('Vaga em Node.js', FLASH)
    );
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    controller.abort(new Error('Parado pelo usuário'));

    await expect(pending).rejects.toThrow('Parado pelo usuário');
    expect(logUsage).toHaveBeenCalledTimes(1);
    expect(logUsage).toHaveBeenCalledWith({
      step: 'analyzeJob',
      provider: 'deepseek',
      ...FLASH,
      attempt: 1,
      transportAttempt: 1,
      outcome: 'aborted',
      durationMs: expect.any(Number),
      assumedTokens: { promptTokens: expect.any(Number), completionTokens: expect.any(Number) }
    });
  });
});
