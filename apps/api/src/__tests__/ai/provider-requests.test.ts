import { describe, expect, it, vi } from 'vitest';
import OpenAI from 'openai';
import type { ModelChoice } from '@contrate-me/shared';
import { AiProviderError, InvalidAiResponseError } from '../../lib/ai-errors.js';
import {
  AiService,
  DEFAULT_AI_REQUEST_POLICY,
  type AiServiceOptions
} from '../../services/ai/index.js';
import { requestSignal } from '../../services/ai/request-signal.js';
import { resolveRequestPolicy } from '../../services/ai/request-policy.js';
import { completion, mockJobAnalysis, mockProfile } from './ai-fixtures.js';

const FLASH: ModelChoice = { model: 'deepseek-flash', reasoning: 'off' };

function serviceWith(create: ReturnType<typeof vi.fn>, options: Partial<AiServiceOptions> = {}) {
  return new AiService({
    getApiKey: () => 'sk-test',
    baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
    clientFactory: () => ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>,
    ...options
  });
}

const apiError = (status: number, code?: string) =>
  OpenAI.APIError.generate(status, { error: { message: 'raw provider text', code } }, '', {});

describe('AI provider requests', () => {
  it('gives thinking steps the longer timeout and delegates retries to the app (SDK maxRetries: 0)', async () => {
    const create = vi.fn().mockResolvedValue(completion(mockJobAnalysis));
    const service = serviceWith(create);
    await service.analyzeJob('Vaga', FLASH);
    await service.analyzeJob('Vaga', { model: 'deepseek-flash', reasoning: 'high' });
    await service.analyzeJob('Vaga', { model: 'gpt-6.2-sol', reasoning: 'medium' });
    const [direct, thinking, openai] = create.mock.calls.map(([, options]) => options);
    expect(direct).toMatchObject({
      timeout: DEFAULT_AI_REQUEST_POLICY.direct.timeoutMs,
      maxRetries: 0
    });
    expect(thinking).toMatchObject({
      timeout: DEFAULT_AI_REQUEST_POLICY.thinking.timeoutMs,
      maxRetries: 0
    });
    // OpenAI always thinks.
    expect(openai).toMatchObject({
      timeout: DEFAULT_AI_REQUEST_POLICY.thinking.timeoutMs,
      maxRetries: 0
    });
  });

  it('takes timeouts, retries and attempts from its options', async () => {
    const create = vi.fn().mockResolvedValue(completion('não é JSON'));
    const service = serviceWith(create, {
      requestPolicy: { directTimeoutMs: 5_000, maxRetries: 0, maxAttempts: 1 }
    });
    await expect(service.analyzeJob('Vaga', FLASH)).rejects.toBeInstanceOf(InvalidAiResponseError);
    // One attempt means no corrective retry.
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]![1]).toMatchObject({ timeout: 5_000, maxRetries: 0 });
  });

  it.each([
    [apiError(401), 'auth', false],
    [apiError(402), 'quota', false],
    [apiError(429, 'insufficient_quota'), 'quota', false],
    [apiError(429), 'rate_limit', true],
    [apiError(504), 'timeout', true],
    [apiError(500), 'server', true],
    [apiError(400), 'rejected', true],
    [new OpenAI.APIConnectionTimeoutError(), 'timeout', true],
    [new OpenAI.APIConnectionError({}), 'network', true]
  ] as const)('classifies a provider failure as %s', async (err, kind, retryable) => {
    const service = serviceWith(vi.fn().mockRejectedValue(err), {
      requestPolicy: { maxRetries: 0 }
    });
    const error: unknown = await service.analyzeJob('Vaga', FLASH).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiProviderError);
    expect(error).toMatchObject({ kind, retryable, cause: err });
    // The provider's own text stays in the log message, never in what the user reads.
    expect((error as AiProviderError).userMessage).not.toContain('raw provider text');
  });

  it('passes a stopped request on as it was thrown', async () => {
    const stopped = new AbortController();
    const abort = new OpenAI.APIUserAbortError();
    const create = vi.fn(async () => {
      stopped.abort();
      throw abort;
    });
    const service = serviceWith(create);
    const error = await requestSignal
      .run(stopped.signal, () => service.analyzeJob('Vaga', FLASH))
      .catch((e: unknown) => e);
    expect(error).toBe(abort);
  });

  it('reads DeepSeek thinking but never asks OpenAI for it', async () => {
    const create = vi
      .fn()
      .mockResolvedValue(completion({ strategySummary: '', assessments: [] }, 'pensei'));
    const service = serviceWith(create);
    const deepseek = await service.assessFit(mockProfile, mockJobAnalysis, FLASH);
    const openai = await service.assessFit(mockProfile, mockJobAnalysis, {
      model: 'gpt-6.2-sol',
      reasoning: 'medium'
    });
    expect(deepseek.reasoningContent).toBe('pensei');
    expect(openai.reasoningContent).toBeUndefined();
  });
});

describe('resolveRequestPolicy', () => {
  it('applies a retry override to direct steps but never raises thinking retries above the default', () => {
    const policy = resolveRequestPolicy({ maxRetries: 5 });
    expect(policy.direct.maxRetries).toBe(5);
    expect(policy.thinking.maxRetries).toBe(DEFAULT_AI_REQUEST_POLICY.thinking.maxRetries);
  });

  it('lets a retry override turn thinking retries off', () => {
    expect(resolveRequestPolicy({ maxRetries: 0 }).thinking.maxRetries).toBe(0);
  });
});
