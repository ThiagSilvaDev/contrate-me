import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type OpenAI from 'openai';
import type { JobAnalysis, ModelChoice } from '@contrate-me/shared';
import { AiService, DEFAULT_AI_REQUEST_POLICY } from '../../services/ai/index.js';
import { requestSignal } from '../../services/ai/request-signal.js';
import { createTestApp, type TestAppContext } from '../test-helpers.js';

const FLASH: ModelChoice = { model: 'deepseek-flash', reasoning: 'off' };
const JOB_TEXT =
  'Vaga de engenharia backend com Node.js, PostgreSQL e Docker para construir APIs escaláveis.';

const analysis: JobAnalysis = {
  title: 'Backend Engineer',
  company: 'Acme',
  location: 'Remoto',
  seniority: 'Pleno',
  summary: 'APIs em Node.js.',
  mustHaveRequirements: [{ text: 'Node.js' }],
  niceToHaveRequirements: [],
  eligibility: [],
  keywords: ['Node.js'],
  technologies: ['Node.js'],
  responsibilities: []
};

/** A promise that settles when the test calls `release`. */
function gate() {
  let release!: () => void;
  const opened = new Promise<void>((resolve) => (release = resolve));
  return { opened, release };
}

describe('request signal in the AI client', () => {
  /** A provider stub that waits for `gate` and, like the real SDK, rejects once its signal aborts. */
  function service(wait: Promise<void>) {
    const create = vi.fn(
      (_body: unknown, options: { signal?: AbortSignal }) =>
        new Promise((resolve, reject) => {
          options.signal?.addEventListener('abort', () => reject(options.signal!.reason), {
            once: true
          });
          void wait.then(() =>
            resolve({
              choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(analysis) } }]
            })
          );
        })
    );
    const ai = new AiService({
      getApiKey: () => 'sk-test',
      baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
      clientFactory: () =>
        ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>
    });
    return { ai, create };
  }

  it('sends no signal to the provider outside a chat turn', async () => {
    const { ai, create } = service(Promise.resolve());
    await expect(ai.analyzeJob(JOB_TEXT, FLASH)).resolves.toMatchObject({
      title: 'Backend Engineer'
    });
    // Every request carries explicit limits instead of the SDK's 10 minutes and 2 retries.
    expect(create.mock.calls[0][1]).toEqual({
      signal: undefined,
      timeout: DEFAULT_AI_REQUEST_POLICY.direct.timeoutMs,
      maxRetries: DEFAULT_AI_REQUEST_POLICY.direct.maxRetries
    });
  });

  it('cancels only the provider request of the turn that was stopped', async () => {
    const { opened, release } = gate();
    const { ai, create } = service(opened);
    const stopped = new AbortController();
    const running = new AbortController();

    const first = requestSignal.run(stopped.signal, () => ai.analyzeJob(JOB_TEXT, FLASH));
    const second = requestSignal.run(running.signal, () => ai.analyzeJob(JOB_TEXT, FLASH));
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(2));

    // Each concurrent call carries the signal of its own async context.
    expect(create.mock.calls.map(([, options]) => options.signal)).toEqual([
      stopped.signal,
      running.signal
    ]);

    stopped.abort(new Error('Parado pelo usuário'));
    release();
    await expect(first).rejects.toThrow('Parado pelo usuário');
    await expect(second).resolves.toMatchObject({ title: 'Backend Engineer' });
    expect(requestSignal.getStore()).toBeUndefined();
  });
});

describe('request signal in the application service', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  it('stores no application when its turn stops during the analysis, and keeps the other turn', async () => {
    const { opened, release } = gate();
    vi.mocked(ctx.ai.analyzeJob).mockImplementation(async () => {
      await opened;
      return analysis;
    });
    const stopped = new AbortController();
    const running = new AbortController();

    const first = requestSignal.run(stopped.signal, () =>
      ctx.applications.createAndAnalyze({ jobUrl: '', rawJobText: JOB_TEXT })
    );
    const second = requestSignal.run(running.signal, () =>
      ctx.applications.createAndAnalyze({ jobUrl: '', rawJobText: JOB_TEXT })
    );
    await vi.waitFor(() => expect(ctx.ai.analyzeJob).toHaveBeenCalledTimes(2));

    stopped.abort(new Error('Parado pelo usuário'));
    release();

    await expect(first).rejects.toThrow('Parado pelo usuário');
    const created = await second;
    expect((await ctx.applications.list()).map(({ id }) => id)).toEqual([created.id]);
  });

  it('does not call the AI when the turn was already stopped', async () => {
    const stopped = new AbortController();
    stopped.abort(new Error('Parado pelo usuário'));

    await expect(
      requestSignal.run(stopped.signal, () =>
        ctx.applications.createAndAnalyze({ jobUrl: '', rawJobText: JOB_TEXT })
      )
    ).rejects.toThrow('Parado pelo usuário');
    expect(ctx.ai.analyzeJob).not.toHaveBeenCalled();
    expect(await ctx.applications.list()).toEqual([]);
  });
});
