import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage, ChatThread, ChatTurnEvent, TailoringPlan } from '@contrate-me/shared';
import {
  createTestApp,
  populateTestProfile,
  propose,
  type TestAppContext
} from '../test-helpers.js';

const JOB_TEXT =
  'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js e Docker com foco em APIs confiáveis e escaláveis.';
const TURN_ID = '7b0c2f0e-5a0f-4d59-9b1e-0d3f5f1f7a11';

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

describe('Turns that outlive their request', () => {
  const EDIT = { text: 'encurte o resumo', intent: 'edit', turnId: TURN_ID };

  /** Makes the next edit wait until `release` is called. */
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
  async function slowEdit() {
    const release = await gateEdit();
    const request = ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/chat`,
      payload: EDIT
    });
    await vi.waitFor(() => expect(ctx.ai.chatEdit).toHaveBeenCalled());
    return { release, request };
  }

  /**
   * Starts the same edit over a real socket. An injected request with a body ignores its
   * abort signal, so only closing a real connection is what a page leaving does.
   */
  async function slowEditOverSocket() {
    const release = await gateEdit();
    const address = await ctx.server.listen({ port: 0, host: '127.0.0.1' });
    // Holds a function, not the promise itself, which `resolve` would wait for.
    const opened = new Promise<() => Promise<void>>((resolve) =>
      ctx.server.server.once('request', (_req, res) => {
        const closed = new Promise<void>((done) => res.once('close', () => done()));
        resolve(() => closed);
      })
    );
    const page = new AbortController();
    void fetch(`${address}/api/applications/${id}/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ctx.app.headers },
      body: JSON.stringify(EDIT),
      signal: page.signal
    })
      .then((response) => response.text())
      .catch(() => undefined);
    const responseClosed = await opened;
    await vi.waitFor(() => expect(ctx.ai.chatEdit).toHaveBeenCalled());
    /** Closes the connection and waits until the server has seen it close. */
    const leave = async () => {
      page.abort();
      await responseClosed();
    };
    return { release, leave };
  }

  it('goes on after the page leaves, and can be followed again from the start', async () => {
    const { release, leave } = await slowEditOverSocket();
    await leave();

    const during = await thread();
    expect(during.activeTurnId).toBe(TURN_ID);
    expect(during.messages.at(-1)).toMatchObject({ role: 'user', status: 'ok' });

    const followed = ctx.app.inject({ method: 'GET', url: `/api/chat/turns/${TURN_ID}/events` });
    release();
    const events = parseEvents((await followed).body);
    expect(events.map(({ type }) => type)).toEqual(['message', 'status', 'message', 'done']);
    expect(events[1]).toMatchObject({ type: 'status', at: expect.any(String) });

    const after = await thread();
    expect(after.activeTurnId).toBeUndefined();
    expect(after.messages.at(-1)?.cards[0]).toMatchObject({ kind: 'changes' });
    // A page that was still reconnecting gets the end too.
    const late = await ctx.app.inject({
      method: 'GET',
      url: `/api/chat/turns/${TURN_ID}/events`
    });
    expect(parseEvents(late.body).at(-1)?.type).toBe('done');
  });

  it('stops only when asked, and refuses the same turn twice', async () => {
    const { release, request } = await slowEdit();
    expect((await post(`/api/chat/turns/${TURN_ID}/stop`)).statusCode).toBe(200);
    expect((await thread()).activeTurnId).toBeUndefined();
    release();
    await request;
    const stored = await thread();
    expect(stored.messages).toEqual([
      expect.objectContaining({ role: 'user', status: 'interrupted' })
    ]);
    const again = await post(`/api/applications/${id}/chat`, {
      text: 'encurte',
      intent: 'edit',
      turnId: TURN_ID
    });
    expect(again.statusCode).toBe(409);
  });

  it('honours a stop that arrives before its turn', async () => {
    await propose(ctx.applications, id);
    await post(`/api/chat/turns/${TURN_ID}/stop`);
    await post(`/api/applications/${id}/chat`, {
      text: 'encurte o resumo',
      intent: 'edit',
      turnId: TURN_ID
    });
    expect((await thread()).messages.map(({ status }) => status)).toEqual(['interrupted']);
  });

  it('answers 404 for a turn it does not know and ignores its stop', async () => {
    const missing = await ctx.app.inject({ method: 'GET', url: '/api/chat/turns/nope/events' });
    expect(missing.statusCode).toBe(404);
    expect((await post('/api/chat/turns/nope/stop')).statusCode).toBe(200);
  });
});

describe('Requirements the user corrects', () => {
  const focus = (payload: object) =>
    ctx.app.inject({ method: 'PATCH', url: `/api/applications/${id}/fit/focus`, payload });

  it('stores the priority of a requirement', async () => {
    await ctx.applications.assessFit(id, {});
    const res = await focus({ requirementId: 'requirement-1', focus: 'highlight' });
    expect(res.statusCode).toBe(200);
    expect(res.json().fitAssessment.requirements[0].focus).toBe('highlight');
    expect((await focus({ requirementId: 'nope', focus: 'ignore' })).statusCode).toBe(404);
    expect((await focus({ requirementId: 'requirement-1', focus: 'x' })).statusCode).toBe(400);
  });

  const declare = (answer: string) =>
    post(`/api/applications/${id}/chat`, {
      command: 'add_evidence',
      evidence: { requirementId: 'requirement-1', answer }
    });

  it('keeps a declared experience as one answer, without touching the profile or the draft', async () => {
    await ctx.applications.assessFit(id, {});
    expect((await declare('Usei por 3 anos.')).statusCode).toBe(409);
    await ctx.applications.generateEvidenceQuestions(id, {});
    const profile = (await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json();

    const told = messagesOf(parseEvents((await declare('Usei por 3 anos.')).body));
    expect(told[0]!.text).toBe('Qual é a sua experiência com “TypeScript”?\nUsei por 3 anos.');
    expect(ctx.ai.proposeTailoring).not.toHaveBeenCalled();
    await declare('Usei por 4 anos.');
    const declared = async () =>
      (await ctx.applications.getById(id)).evidenceQuestions!.questions.filter(
        (item) => item.declared
      );
    expect(await declared()).toEqual([
      expect.objectContaining({ answer: 'Usei por 4 anos.', requirementId: 'requirement-1' })
    ]);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json()).toEqual(profile);

    // A new round of questions does not drop it.
    await ctx.applications.generateEvidenceQuestions(id, {});
    expect(await declared()).toHaveLength(1);
  });

  it('updates the résumé with a declared experience once there is a draft', async () => {
    await ctx.applications.assessFit(id, {});
    await ctx.applications.generateEvidenceQuestions(id, {});
    await propose(ctx.applications, id);
    await declare('Usei por 3 anos.');
    expect(vi.mocked(ctx.ai.chatEdit).mock.calls[0]![0].message).toContain('Usei por 3 anos.');
  });
});

describe('Items the user picks by hand', () => {
  const items = (payload: object) => post(`/api/applications/${id}/chat/manual-items`, payload);

  it('hides, shows and moves items as versions that can be undone', async () => {
    await propose(ctx.applications, id);
    const plan = async () => (await ctx.applications.getById(id)).tailoringPlan as TailoringPlan;
    const record = (await plan()).experiences.find(({ bullets }) => bullets.length)!;
    const bullet = record.bullets[0]!;

    const hidden = await items({ visibility: [{ itemId: bullet.id, included: false }] });
    expect(hidden.statusCode).toBe(200);
    expect((await plan()).experiences.flatMap(({ bullets }) => bullets)).toContainEqual(
      expect.objectContaining({ id: bullet.id, included: false })
    );
    const body = hidden.json();
    expect(body.checkpoints.at(-1)).toMatchObject({ origin: 'manual', changeCount: 1 });

    const undone = await post(`/api/applications/${id}/chat/undo`, {
      messageId: body.messages[0].id
    });
    expect(undone.statusCode).toBe(200);
    expect(undone.json().messages[0].cards[0].checkpointId).toBe(
      undone.json().checkpoints.at(-1).id
    );
    expect((await plan()).experiences.flatMap(({ bullets }) => bullets)).toContainEqual(
      expect.objectContaining({ id: bullet.id, included: true })
    );

    // Already at the top: nothing changes and no version is stored.
    const before = (await thread()).checkpoints.length;
    await items({ move: { itemId: bullet.id, direction: 'up' } });
    expect((await thread()).checkpoints).toHaveLength(before);
    expect((await items({ move: { itemId: 'nope', direction: 'up' } })).statusCode).toBe(404);
    expect((await items({ visibility: [{ itemId: 'nope', included: false }] })).statusCode).toBe(
      404
    );
  });
});
