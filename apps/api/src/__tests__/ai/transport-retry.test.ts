import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OpenAI from 'openai';
import type { ModelChoice } from '@contrate-me/shared';
import { AiProviderError } from '../../lib/ai-errors.js';
import { AiService, type AiServiceOptions } from '../../services/ai/index.js';
import { requestSignal } from '../../services/ai/request-signal.js';
import { completion, mockJobAnalysis } from './ai-fixtures.js';

const FLASH: ModelChoice = { model: 'deepseek-flash', reasoning: 'off' };

function apiError(status: number, headers: Record<string, string> = {}, code?: string) {
  return OpenAI.APIError.generate(
    status,
    { error: { message: 'provider error', code } },
    '',
    headers
  );
}

function makeService(create: ReturnType<typeof vi.fn>, options: Partial<AiServiceOptions> = {}) {
  const logUsage = vi.fn();
  const service = new AiService({
    getApiKey: () => 'sk-test',
    baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
    clientFactory: () => ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>,
    logUsage,
    ...options
  });
  return {
    service,
    logUsage,
    logged: () => logUsage.mock.calls.map(([usage]) => usage)
  };
}

describe('app-level transport retries', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('retries a 429 and records both transport attempts with one final result', async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(apiError(429))
      .mockResolvedValueOnce(completion(mockJobAnalysis));
    const { service, logged } = makeService(create);

    const promise = service.analyzeJob('Vaga em Node.js', FLASH);
    await vi.advanceTimersByTimeAsync(500);
    const result = await promise;

    expect(result.title).toBe(mockJobAnalysis.title);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0]![1]).toMatchObject({ maxRetries: 0 });
    expect(create.mock.calls[1]![1]).toMatchObject({ maxRetries: 0 });
    expect(logged()).toEqual([
      expect.objectContaining({
        step: 'analyzeJob',
        attempt: 1,
        transportAttempt: 1,
        outcome: 'failed',
        errorKind: 'rate_limit',
        httpStatus: 429
      }),
      expect.objectContaining({
        step: 'analyzeJob',
        attempt: 1,
        transportAttempt: 2,
        outcome: 'accepted'
      })
    ]);
  });

  it('does not retry a 401 auth error', async () => {
    const create = vi.fn().mockRejectedValueOnce(apiError(401));
    const { service, logged } = makeService(create);

    await expect(service.analyzeJob('Vaga em Node.js', FLASH)).rejects.toMatchObject({
      kind: 'auth',
      status: 401
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(logged()).toEqual([
      expect.objectContaining({
        attempt: 1,
        transportAttempt: 1,
        outcome: 'failed',
        errorKind: 'auth',
        httpStatus: 401
      })
    ]);
  });

  it('honours the retry-after header in seconds before retrying', async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(apiError(429, { 'retry-after': '3' }))
      .mockResolvedValueOnce(completion(mockJobAnalysis));
    const { service } = makeService(create);

    const promise = service.analyzeJob('Vaga em Node.js', FLASH);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(create).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await expect(promise).resolves.toMatchObject({ title: mockJobAnalysis.title });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('honours retry-after-ms and caps retries at policy.maxRetries', async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(apiError(503, { 'retry-after-ms': '1200' }))
      .mockRejectedValueOnce(apiError(503, { 'retry-after-ms': '1200' }))
      .mockRejectedValueOnce(apiError(503, { 'retry-after-ms': '1200' }));
    const { service, logged } = makeService(create, { requestPolicy: { maxRetries: 2 } });

    const promise = service.analyzeJob('Vaga em Node.js', FLASH);
    // Attach handler before advancing timers so Node does not flag an unhandled rejection.
    const caught = promise.catch((err: unknown) => err);
    await vi.advanceTimersByTimeAsync(2_400);
    const err = await caught;

    expect(err).toBeInstanceOf(AiProviderError);
    expect(err).toMatchObject({ kind: 'server', status: 503 });
    expect(create).toHaveBeenCalledTimes(3);
    expect(logged().map((entry) => entry.transportAttempt)).toEqual([1, 2, 3]);
  });

  it('checks the budget again before each retry', async () => {
    const create = vi.fn().mockRejectedValue(apiError(503));
    const checkBudget = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('sem orçamento'));
    const { service } = makeService(create, { checkBudget });

    const caught = service.analyzeJob('Vaga em Node.js', FLASH).catch((err: unknown) => err);
    await vi.advanceTimersByTimeAsync(500);
    expect(await caught).toMatchObject({ message: 'sem orçamento' });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('assumes what a request that timed out used, but not one the provider refused', async () => {
    const create = vi
      .fn()
      .mockImplementationOnce(async () => {
        // The mocked clock also moves `performance.now()`.
        await new Promise((resolve) => setTimeout(resolve, 120_000));
        throw new OpenAI.APIConnectionTimeoutError();
      })
      .mockRejectedValueOnce(apiError(504))
      .mockResolvedValueOnce(completion(mockJobAnalysis));
    const { service, logged } = makeService(create);

    const promise = service.analyzeJob('Vaga em Node.js', FLASH);
    await vi.advanceTimersByTimeAsync(122_000);
    await promise;

    const [timedOut, refused, accepted] = logged();
    expect(timedOut).toMatchObject({ outcome: 'failed', errorKind: 'timeout' });
    // Two minutes of writing would pass the limit the request asked for.
    expect(timedOut.assumedTokens.completionTokens).toBe(create.mock.calls[0]![0].max_tokens);
    expect(timedOut.assumedTokens.promptTokens).toBeGreaterThan(100);
    expect(refused).toMatchObject({ errorKind: 'timeout', httpStatus: 504 });
    expect(refused).not.toHaveProperty('assumedTokens');
    expect(accepted).not.toHaveProperty('assumedTokens');
  });

  it('cancels immediately if requestSignal aborts during transport retry backoff', async () => {
    const create = vi.fn().mockRejectedValueOnce(apiError(429, { 'retry-after': '10' }));
    const { service } = makeService(create);
    const controller = new AbortController();

    const promise = requestSignal.run(controller.signal, () =>
      service.analyzeJob('Vaga em Node.js', FLASH)
    );
    const caught = promise.catch((err: unknown) => err);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(create).toHaveBeenCalledTimes(1);

    controller.abort(new Error('Parado pelo usuário'));
    const err = await caught;
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe('Parado pelo usuário');
    expect(create).toHaveBeenCalledTimes(1);
  });
});
