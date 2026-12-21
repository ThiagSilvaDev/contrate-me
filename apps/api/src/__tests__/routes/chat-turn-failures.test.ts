import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage, ChatThread, ChatTurnEvent } from '@contrate-me/shared';
import { listMessages } from '../../repositories/chat-repository.js';
import { HttpError } from '../../lib/http-error.js';
import { getAiContext } from '../../services/ai/ai-context.js';
import { BUDGET_EXCEEDED_CODE, BUDGET_EXCEEDED_MESSAGE } from '../../services/ai/budget-guard.js';
import { requestSignal } from '../../services/ai/request-signal.js';
import {
  createTestApp,
  populateTestProfile,
  propose,
  type TestAppContext
} from '../test-helpers.js';

const JOB_TEXT =
  'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js e Docker com foco em APIs confiáveis e escaláveis.';
const TURN_ID = '3f2a1c9e-8d4b-4e6f-a1b2-c3d4e5f6a7b8';
const OTHER_TURN_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
/** How long a finished turn stays readable, and how long an early stop waits. */
const KEEP_FINISHED_MS = 10 * 60_000;
const KEEP_EARLY_STOP_MS = 30_000;

let ctx: TestAppContext;
let id: string;

beforeEach(async () => {
  ctx = await createTestApp();
  await populateTestProfile(ctx.app);
  const created = await ctx.app.inject({
    method: 'POST',
    url: '/api/applications',
    payload: { rawJobText: JOB_TEXT }
  });
  id = created.json().id;
});

afterEach(async () => {
  vi.useRealTimers();
  await ctx.cleanup();
});

function parseEvents(body: string): ChatTurnEvent[] {
  return body
    .split('\n\n')
    .filter((chunk) => chunk.startsWith('data: '))
    .map((chunk) => JSON.parse(chunk.slice('data: '.length)) as ChatTurnEvent);
}

const messagesOf = (events: ChatTurnEvent[]): ChatMessage[] =>
  events.flatMap((event) => (event.type === 'message' ? [event.message] : []));

async function thread(): Promise<ChatThread> {
  return (await ctx.app.inject({ method: 'GET', url: `/api/applications/${id}/chat` })).json();
}

const post = (path: string, payload: object = {}) =>
  ctx.app.inject({ method: 'POST', url: path, payload });

const edit = (turnId = TURN_ID) =>
  post(`/api/applications/${id}/chat`, { text: 'encurte o resumo', intent: 'edit', turnId });

const follow = (turnId: string) =>
  ctx.app.inject({ method: 'GET', url: `/api/chat/turns/${turnId}/events` });

/** Makes the next edit wait until `release` is called, whatever its stop signal says. */
async function gateEdit(): Promise<() => void> {
  await propose(ctx.applications, id);
  const answer = vi.mocked(ctx.ai.chatEdit).getMockImplementation()!;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  vi.mocked(ctx.ai.chatEdit).mockImplementationOnce(async (...args) => {
    await gate;
    return answer(...args);
  });
  return release;
}

/** Starts an edit that waits until `release` is called. */
async function slowEdit(turnId = TURN_ID) {
  const release = await gateEdit();
  const request = edit(turnId);
  await vi.waitFor(() => expect(ctx.ai.chatEdit).toHaveBeenCalled());
  return { release, request };
}

describe('A turn whose AI call fails', () => {
  it('ends with a retryable error reply, frees the application and accepts a retry', async () => {
    await propose(ctx.applications, id);
    vi.mocked(ctx.ai.chatEdit).mockRejectedValueOnce(new Error('provider exploded'));

    const res = await edit();
    expect(res.statusCode).toBe(200);
    const events = parseEvents(res.body);
    expect(events.map(({ type }) => type)).toEqual(['message', 'status', 'message', 'done']);
    const [asked, failed] = messagesOf(events);
    expect(asked).toMatchObject({ role: 'user', status: 'ok' });
    // The provider's own words stay in the log.
    expect(failed).toMatchObject({
      role: 'assistant',
      status: 'error',
      cards: [{ kind: 'error', retryable: true, message: expect.not.stringContaining('exploded') }]
    });

    const after = await thread();
    expect(after.activeTurnId).toBeUndefined();
    expect(after.messages.map(({ role, status }) => [role, status])).toEqual([
      ['user', 'ok'],
      ['assistant', 'error']
    ]);

    const retried = await post(`/api/applications/${id}/chat`, {
      retry: true,
      turnId: OTHER_TURN_ID
    });
    expect(retried.statusCode).toBe(200);
    expect(messagesOf(parseEvents(retried.body))).toEqual([
      expect.objectContaining({ role: 'assistant', status: 'ok', text: 'Encurtei o resumo.' })
    ]);
    // The retry reuses the stored message instead of storing it again.
    expect((await thread()).messages.filter(({ role }) => role === 'user')).toHaveLength(1);
  });

  it('reports a failed first message as an error event and stores no application', async () => {
    const before = (await ctx.app.inject({ method: 'GET', url: '/api/applications' })).json();
    vi.mocked(ctx.ai.analyzeJob).mockRejectedValueOnce(new Error('provider exploded'));

    const res = await post('/api/applications/chat', { text: JOB_TEXT, turnId: TURN_ID });
    const events = parseEvents(res.body);
    expect(events.map(({ type }) => type)).toEqual(['status', 'error']);
    expect(events[1]).toMatchObject({ message: expect.not.stringContaining('exploded') });
    expect((await ctx.app.inject({ method: 'GET', url: '/api/applications' })).json()).toEqual(
      before
    );

    const again = await post('/api/applications/chat', { text: JOB_TEXT, turnId: OTHER_TURN_ID });
    expect(parseEvents(again.body).at(-1)?.type).toBe('done');
  });

  it('emits a budget_warning status event at 80% and maps BUDGET_EXCEEDED to a non-retryable error card', async () => {
    await propose(ctx.applications, id);
    const original = vi.mocked(ctx.ai.chatEdit).getMockImplementation()!;
    vi.mocked(ctx.ai.chatEdit).mockImplementationOnce(async (...args) => {
      getAiContext().onBudgetWarning?.({
        ratio: 0.85,
        spentMicros: 850_000,
        limitMicros: 1_000_000
      });
      return original(...args);
    });

    const warned = await edit(TURN_ID);
    const warnEvents = parseEvents(warned.body);
    expect(warnEvents).toContainEqual(
      expect.objectContaining({
        type: 'status',
        stage: 'budget_warning',
        message: expect.stringContaining('85%')
      })
    );

    vi.mocked(ctx.ai.chatEdit).mockRejectedValueOnce(
      new HttpError(402, BUDGET_EXCEEDED_MESSAGE, { code: BUDGET_EXCEEDED_CODE, retryable: true })
    );
    const blocked = await edit(OTHER_TURN_ID);
    const blockedEvents = parseEvents(blocked.body);
    const errorMessage = messagesOf(blockedEvents).at(-1);
    expect(errorMessage).toMatchObject({
      role: 'assistant',
      status: 'error',
      cards: [
        {
          kind: 'error',
          code: BUDGET_EXCEEDED_CODE,
          retryable: false,
          message: expect.stringContaining('Configurações')
        }
      ]
    });
  });
});

describe('A second turn while one is running', () => {
  it('is refused with 409 and stores nothing, while the first one goes on', async () => {
    const { release, request } = await slowEdit();

    const second = await edit(OTHER_TURN_ID);
    expect(second.statusCode).toBe(409);
    expect(second.json().error).toMatch(/ainda está respondendo/);
    // Other changes to the résumé wait too.
    const items = await post(`/api/applications/${id}/chat/manual-items`, {
      move: { itemId: 'any', direction: 'up' }
    });
    expect(items.statusCode).toBe(409);
    expect((await thread()).activeTurnId).toBe(TURN_ID);

    release();
    const events = parseEvents((await request).body);
    expect(events.at(-1)?.type).toBe('done');
    expect((await thread()).messages.map(({ role }) => role)).toEqual(['user', 'assistant']);
    expect((await edit(OTHER_TURN_ID)).statusCode).toBe(200);
  });

  it('is refused until a stopped turn has wound down, though none shows as active', async () => {
    const { release, request } = await slowEdit();
    await post(`/api/chat/turns/${TURN_ID}/stop`);
    expect((await thread()).activeTurnId).toBeUndefined();
    expect((await edit(OTHER_TURN_ID)).statusCode).toBe(409);

    release();
    await request;
    expect((await edit(OTHER_TURN_ID)).statusCode).toBe(200);
  });
});

describe('Turns that ended or never existed', () => {
  it('shows no active turn and answers 404 for a turn id never started', async () => {
    expect((await thread()).activeTurnId).toBeUndefined();
    const missing = await follow(TURN_ID);
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error).toBe('Esta resposta já terminou.');
  });

  it('replays a finished turn until its keep window ends, then forgets it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await propose(ctx.applications, id);
    await edit();
    expect((await thread()).activeTurnId).toBeUndefined();

    vi.advanceTimersByTime(KEEP_FINISHED_MS - 1);
    const late = await follow(TURN_ID);
    expect(parseEvents(late.body).map(({ type }) => type)).toEqual([
      'message',
      'status',
      'message',
      'done'
    ]);

    vi.advanceTimersByTime(1);
    expect((await follow(TURN_ID)).statusCode).toBe(404);
    expect((await post(`/api/chat/turns/${TURN_ID}/stop`)).statusCode).toBe(200);
    expect((await thread()).activeTurnId).toBeUndefined();
  });

  it('forgets a stop that arrived early once its wait is over', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await propose(ctx.applications, id);
    await post(`/api/chat/turns/${TURN_ID}/stop`);
    vi.advanceTimersByTime(KEEP_EARLY_STOP_MS);

    const res = await edit();
    expect(parseEvents(res.body).at(-1)?.type).toBe('done');
    expect((await thread()).messages.map(({ role, status }) => [role, status])).toEqual([
      ['user', 'ok'],
      ['assistant', 'ok']
    ]);
  });
});

describe('Closing the server with a turn running', () => {
  /** Records the stored messages at the moment the database closes. */
  function messagesWhenDbCloses(): () => ChatMessage[] | undefined {
    // Drizzle keeps the driver it wraps; the app's own type leaves it out.
    const client = (ctx.db as typeof ctx.db & { $client: PGlite }).$client;
    const close = client.close.bind(client);
    let seen: ChatMessage[] | undefined;
    vi.spyOn(client, 'close').mockImplementation(async () => {
      seen = await listMessages(ctx.db, id);
      return close();
    });
    return () => seen;
  }

  it('stops a turn that honours its signal and stores no reply before the database closes', async () => {
    await propose(ctx.applications, id);
    vi.mocked(ctx.ai.chatEdit).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          const signal = requestSignal.getStore()!;
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        })
    );
    const request = edit();
    await vi.waitFor(() => expect(ctx.ai.chatEdit).toHaveBeenCalled());
    const atClose = messagesWhenDbCloses();

    await ctx.app.close();
    expect(atClose()).toEqual([expect.objectContaining({ role: 'user', status: 'interrupted' })]);
    const events = parseEvents((await request).body);
    expect(events.map(({ type }) => type)).toEqual(['message', 'status']);
  });

  it('waits for a turn that ignores its signal, so nothing writes after the close', async () => {
    const { release, request } = await slowEdit();
    const atClose = messagesWhenDbCloses();

    let closed = false;
    const closing = ctx.app.close().then(() => (closed = true));
    for (let tick = 0; tick < 5; tick += 1) await new Promise((done) => setImmediate(done));
    expect(closed).toBe(false);
    expect(atClose()).toBeUndefined();

    release();
    await closing;
    // The edit's answer came back after the stop, so it is dropped, not stored.
    expect(atClose()).toEqual([expect.objectContaining({ role: 'user', status: 'interrupted' })]);
    const events = parseEvents((await request).body);
    expect(events.map(({ type }) => type)).toEqual(['message', 'status']);
  });
});
