import { once } from 'node:events';
import http from 'node:http';
import { setTimeout as pause } from 'node:timers/promises';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BulletSuggestionsSchema,
  MAX_WRITING_NOTES_LENGTH,
  NOTHING_TO_IMPROVE_MESSAGE
} from '@vitfolio/shared';
import type { ApiClient } from '../../dev/sign-in.js';
import { HttpError } from '../../lib/http-error.js';
import { registerProfileWritingRoutes } from '../../routes/profile-writing.js';
import { getAiContext } from '../../services/ai/ai-context.js';
import { BUDGET_EXCEEDED_CODE, BUDGET_EXCEEDED_MESSAGE } from '../../services/ai/budget-guard.js';
import { requestSignal } from '../../services/ai/request-signal.js';
import {
  createTestApp,
  populateTestProfile,
  TEST_APP_URL,
  type TestAppContext
} from '../test-helpers.js';

const URL_PATH = '/api/profile/bullet-suggestions';
const draft = {
  record: {
    kind: 'experience',
    role: 'Analista',
    company: 'Empresa Nova',
    bullets: [{ key: 'b1', content: 'Fiz relatórios.' }]
  },
  notes: 'fechava o mês com a equipe'
};

describe('POST /api/profile/bullet-suggestions', () => {
  let ctx: TestAppContext;
  let log: Array<Record<string, unknown>>;

  beforeEach(async () => {
    log = [];
    ctx = await createTestApp({
      logger: { stream: { write: (line: string) => void log.push(JSON.parse(line)) } }
    });
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  const post = (client: Pick<ApiClient, 'inject'>, payload: object) =>
    client.inject({ method: 'POST', url: URL_PATH, payload });
  const profileOf = async (client: ApiClient) =>
    (await client.inject({ method: 'GET', url: '/api/profile' })).json();

  it('suggests from the draft in the editor and stores nothing', async () => {
    await populateTestProfile(ctx.app);
    const before = await profileOf(ctx.app);
    const context = vi.fn();
    const suggest = vi.mocked(ctx.ai.improveBullets).getMockImplementation()!;
    vi.mocked(ctx.ai.improveBullets).mockImplementation(async (...args) => {
      context(getAiContext());
      return await suggest(...args);
    });

    const res = await post(ctx.app, draft);
    expect(res.statusCode).toBe(200);
    expect(BulletSuggestionsSchema.parse(res.json()).suggestions[0]).toMatchObject({
      bulletKey: 'b1'
    });
    expect(context).toHaveBeenCalledWith({ userId: ctx.userId });
    const [input, model] = vi.mocked(ctx.ai.improveBullets).mock.calls[0]!;
    expect(input).toMatchObject({ record: draft.record, notes: draft.notes, answers: [] });
    expect(model).toEqual({ model: 'deepseek-flash', reasoning: 'off' });
    expect(await profileOf(ctx.app)).toEqual(before);
  });

  it('explains what is missing or too long, without calling the AI', async () => {
    const empty = await post(ctx.app, { record: { kind: 'project' } });
    expect([empty.statusCode, empty.json().error]).toEqual([400, NOTHING_TO_IMPROVE_MESSAGE]);
    const long = await post(ctx.app, { ...draft, notes: 'a'.repeat(MAX_WRITING_NOTES_LENGTH + 1) });
    expect(long.statusCode).toBe(400);
    expect(long.json().error).toContain('grande demais');
    expect((await post(ctx.app, { notes: 'x' })).statusCode).toBe(400);
    expect(ctx.ai.improveBullets).not.toHaveBeenCalled();
  });

  it('needs a session', async () => {
    const res = await ctx.server.inject({
      method: 'POST',
      url: URL_PATH,
      headers: { origin: TEST_APP_URL },
      payload: draft
    });
    expect([res.statusCode, res.json().code]).toEqual([401, 'UNAUTHENTICATED']);
    expect(ctx.ai.improveBullets).not.toHaveBeenCalled();
  });

  it('uses the profile of who is asking, and no one else’s', async () => {
    await populateTestProfile(ctx.app);
    const bruno = await ctx.signInAs('bruno@exemplo.com');
    expect((await post(ctx.app, draft)).statusCode).toBe(200);
    const [own] = vi.mocked(ctx.ai.improveBullets).mock.calls[0]!;
    // The skills matter: the guard refuses the ones this record does not mention.
    expect(own.profile.basics.fullName).toBe('Marina Oliveira');
    expect(own.profile.skillCategories.flatMap(({ skills }) => skills)).toContain('Docker');

    vi.mocked(ctx.ai.improveBullets).mockClear();
    expect((await post(bruno, draft)).statusCode).toBe(200);
    const sent = JSON.stringify(vi.mocked(ctx.ai.improveBullets).mock.calls);
    expect(sent).toContain('Empresa Nova');
    expect(sent).not.toMatch(/Marina|Acme Tech|Vitfolio|Docker/);
  });

  it('says when the monthly limit was reached', async () => {
    vi.mocked(ctx.ai.improveBullets).mockRejectedValueOnce(
      new HttpError(402, BUDGET_EXCEEDED_MESSAGE, { code: BUDGET_EXCEEDED_CODE })
    );
    const res = await post(ctx.app, draft);
    expect([res.statusCode, res.json()]).toEqual([
      402,
      { error: BUDGET_EXCEEDED_MESSAGE, code: BUDGET_EXCEEDED_CODE }
    ]);
  });

  describe('over a real connection', () => {
    let send: (signal?: AbortSignal) => Promise<Response>;
    /** The outcome of each request, as the server logged it. */
    const outcomes = () =>
      log.filter(({ route }) => route === URL_PATH).map(({ status }) => status);

    beforeEach(async () => {
      const address = await ctx.server.listen({ port: 0, host: '127.0.0.1' });
      send = (signal) =>
        fetch(`${address}${URL_PATH}`, {
          method: 'POST',
          headers: { ...ctx.app.headers, 'content-type': 'application/json' },
          body: JSON.stringify(draft),
          signal
        });
    });

    it('stops the AI when the person gives up, and does not report an error', async () => {
      let stopped: AbortSignal | undefined;
      vi.mocked(ctx.ai.improveBullets).mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            stopped = requestSignal.getStore()!;
            stopped.addEventListener('abort', () => reject(stopped!.reason as Error));
          })
      );
      const leaving = new AbortController();
      const answer = send(leaving.signal);
      answer.catch(() => {});
      await vi.waitFor(() => expect(stopped).toBeDefined());
      expect(stopped!.aborted).toBe(false);

      leaving.abort();
      await expect(answer).rejects.toThrow();
      await vi.waitFor(() => expect(stopped!.aborted).toBe(true));
      // The cancelled request has no answer to wait for; by the next one, its end was handled.
      expect((await send()).status).toBe(200);
      expect(log.map(({ msg }) => msg)).not.toContain('Request failed');
    });

    it('does not take a request that is still waiting, or that ended, for a cancelled one', async () => {
      const aborted: boolean[] = [];
      vi.mocked(ctx.ai.improveBullets).mockImplementation(async () => {
        const signal = requestSignal.getStore()!;
        // The body was read long ago and the connection is quiet, but the person still waits.
        await pause(50);
        aborted.push(signal.aborted);
        return { suggestions: [], questions: [] };
      });
      // The second one goes through the connection the first one left open.
      for (let round = 0; round < 2; round++) {
        const res = await send();
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ suggestions: [], questions: [] });
      }
      expect(aborted).toEqual([false, false]);
      await vi.waitFor(() => expect(outcomes()).toEqual([200, 200]));
    });

    it('keeps the real reason of a failure nobody cancelled', async () => {
      vi.mocked(ctx.ai.improveBullets).mockRejectedValueOnce(
        new HttpError(402, BUDGET_EXCEEDED_MESSAGE, { code: BUDGET_EXCEEDED_CODE })
      );
      const res = await send();
      expect([res.status, ((await res.json()) as { code: string }).code]).toEqual([
        402,
        BUDGET_EXCEEDED_CODE
      ]);
    });
  });
});

it('does not start the AI for someone who left before the request was handled', async () => {
  const app = Fastify();
  const improveBullets = vi.fn();
  const arrived = vi.fn();
  const handled = vi.fn();
  app.decorateRequest('sessionUser', null);
  // Checking the session takes a moment, and the person closes the page meanwhile.
  app.addHook('preHandler', async (request) => {
    request.sessionUser = { id: 'me' } as typeof request.sessionUser;
    arrived();
    await once(request.raw.socket, 'close');
    await pause(10);
  });
  app.setErrorHandler((err: HttpError, _request, reply) => {
    handled(err.statusCode);
    return reply.code(err.statusCode).send();
  });
  registerProfileWritingRoutes(app, () => ({ improveBullets }) as never);
  try {
    const request = http.request(`${await app.listen({ port: 0, host: '127.0.0.1' })}${URL_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' }
    });
    request.on('error', () => {});
    request.end(JSON.stringify(draft));
    await vi.waitFor(() => expect(arrived).toHaveBeenCalled());
    request.destroy();
    await vi.waitFor(() => expect(handled).toHaveBeenCalledWith(499));
    expect(improveBullets).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});
