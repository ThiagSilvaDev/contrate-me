import { describe, expect, it, vi } from 'vitest';
import OpenAI from 'openai';
import { HttpError } from '../../lib/http-error.js';
import { AiProviderError } from '../../lib/ai-errors.js';
import { toUserError } from '../../lib/user-error.js';
import { AiService } from '../../services/ai/index.js';

const apiError = (status: number, code?: string) =>
  OpenAI.APIError.generate(status, { error: { message: 'raw provider text', code } }, '', {});

describe('toUserError', () => {
  it.each([
    ['rate limit', apiError(429), /pedidos demais/, true],
    ['empty OpenAI balance', apiError(429, 'insufficient_quota'), /sem saldo/, false],
    ['empty DeepSeek balance', apiError(402), /sem saldo/, false],
    ['refused key', apiError(401), /quem administra o app/, false],
    ['forbidden key', apiError(403), /quem administra o app/, false],
    ['provider outage', apiError(503), /com problemas/, true],
    ['refused request', apiError(400), /não aceitou/, true],
    ['timeout', new OpenAI.APIConnectionTimeoutError(), /demorou demais/, true],
    ['no connection', new OpenAI.APIConnectionError({}), /internet/, true],
    ['internal error', new Error('SQLITE_BUSY'), /Algo deu errado/, true],
    ['classified rate limit', new AiProviderError('rate_limit', 429), /pedidos demais/, true],
    ['classified refused key', new AiProviderError('auth', 401), /quem administra o app/, false]
  ])('explains a %s', (_name, err, message, retryable) => {
    const result = toUserError(err);
    expect(result.message).toMatch(message);
    expect(result.message).not.toContain('raw provider text');
    expect(result.retryable).toBe(retryable);
  });

  it('passes messages already written for the user', () => {
    expect(toUserError(new HttpError(422, 'Cole o texto.', { code: 'X' }))).toEqual({
      message: 'Cole o texto.',
      code: 'X',
      retryable: false
    });
  });

  it('hides the detail of an unusable AI answer, which stays in the error', async () => {
    const create = vi.fn(async () => ({
      choices: [{ finish_reason: 'stop', message: { content: ' ' } }]
    }));
    const service = new AiService({
      getApiKey: () => 'sk-test',
      baseUrls: { deepseek: 'http://deepseek.test', openai: 'http://openai.test' },
      clientFactory: () =>
        ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>
    });
    const error: unknown = await service
      .analyzeJob('Vaga', { model: 'deepseek-flash', reasoning: 'off' })
      .catch((err: unknown) => err);
    expect((error as Error).message).toContain('A resposta veio vazia');
    expect(toUserError(error).message).toMatch(/^A IA devolveu uma resposta incompleta/);
  });
});
