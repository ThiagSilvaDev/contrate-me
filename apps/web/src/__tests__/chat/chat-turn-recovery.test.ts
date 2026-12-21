// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import {
  DEFAULT_MODEL_CHOICE,
  type ChatMessage,
  type ChatThread,
  type ChatTurnEvent,
  type FullProfile,
  type SettingsResponse
} from '@contrate-me/shared';
import { chatApi } from '../../lib/api/chat.js';
import { ApiError } from '../../lib/api/http.js';
import { appState } from '../../lib/app-state.svelte.js';
import * as readiness from '../../lib/readiness.js';
import { router } from '../../lib/router.svelte.js';
import { toast } from '../../lib/toast.svelte.js';
import ApplicationChatPage from '../../pages/ApplicationChatPage.svelte';
import { buildApplicationDetail } from '../fixtures.js';

const EVENTS_URL = '/api/chat/turns/turn-1/events';
const STOP_URL = '/api/chat/turns/turn-1/stop';
const CHAT_URL = '/api/applications/app/chat';

const application = buildApplicationDetail();

function chatMessage(id: string, role: 'user' | 'assistant', text: string): ChatMessage {
  return {
    id,
    applicationId: 'app',
    role,
    text,
    status: 'ok',
    cards: [],
    references: [],
    createdAt: '2026-12-15T10:00:00.000Z'
  };
}

const question = chatMessage('m1', 'user', 'Pergunta antes do reload');
const answer = chatMessage('m2', 'assistant', 'Resposta da IA ao vivo');

/**
 * An SSE response the test writes into, like the server streaming a turn. As with the
 * browser's fetch, aborting the request's signal errors the body that is being read.
 */
function sseStream(signal?: AbortSignal | null) {
  const encoder = new TextEncoder();
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const cancelled = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      stream = controller;
    },
    cancel: cancelled
  });
  signal?.addEventListener('abort', () => stream.error(signal.reason));
  return {
    response: new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }),
    cancelled,
    emit: (event: ChatTurnEvent) =>
      stream.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)),
    close: () => stream.close()
  };
}

type Stream = ReturnType<typeof sseStream>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Stubs `fetch` with the API a reloaded chat page talks to. */
function stubServer({
  threads,
  events = 'stream'
}: {
  /** What each read of the thread returns, in order; the last one repeats. */
  threads: ChatThread[];
  /** How the server answers a request for the turn's events. */
  events?: 'stream' | 404;
}) {
  const streams: Stream[] = [];
  const signals: AbortSignal[] = [];
  let reads = 0;
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/api/applications/app') return json(application);
      if (url === '/api/applications/app/usage') {
        return json({
          applicationId: 'app',
          totals: {
            calls: 0,
            failedCalls: 0,
            abortedCalls: 0,
            retriedCalls: 0,
            promptTokens: 0,
            cachedTokens: 0,
            completionTokens: 0,
            reasoningTokens: 0,
            estCostMicros: 0,
            estCostUsd: 0
          },
          rows: [],
          pricingAsOf: '2026-12-19'
        });
      }
      if (url === CHAT_URL && method === 'GET') {
        return json(threads[Math.min(reads++, threads.length - 1)]);
      }
      if (url === EVENTS_URL || (url === CHAT_URL && method === 'POST')) {
        if (url === EVENTS_URL && events === 404) {
          return json({ error: 'Turno não encontrado.' }, 404);
        }
        signals.push(init!.signal!);
        const stream = sseStream(init?.signal);
        streams.push(stream);
        return stream.response;
      }
      if (url === STOP_URL) return json({ ok: true });
      return json({ error: `Unexpected ${method} ${url}` }, 500);
    });
  const calls = (url: string, method = 'GET') =>
    fetch.mock.calls.filter(
      ([input, init]) => String(input) === url && (init?.method ?? 'GET') === method
    );
  return { fetch, streams, signals, calls, threadReads: () => reads };
}

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
  Element.prototype.getAnimations ??= () => [];
  Element.prototype.scrollTo ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  vi.spyOn(appState, 'loadProfile').mockResolvedValue(null as unknown as FullProfile);
  vi.spyOn(appState, 'loadSettings').mockResolvedValue({
    defaultModel: DEFAULT_MODEL_CHOICE.model,
    defaultReasoning: DEFAULT_MODEL_CHOICE.reasoning
  } as SettingsResponse);
  vi.spyOn(appState, 'loadApplications').mockResolvedValue();
  vi.spyOn(appState, 'missingKeys').mockReturnValue([]);
  vi.spyOn(readiness, 'evaluateProfileReadiness').mockReturnValue({
    isReadyForApplications: true,
    percent: 100,
    missingLabels: []
  } as unknown as ReturnType<typeof readiness.evaluateProfileReadiness>);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);
});

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function flush() {
  for (let i = 0; i < 5; i++) {
    await tick();
    await Promise.resolve();
  }
  flushSync();
}

/** Opens the chat page as a reload would, and waits until it follows the running turn. */
async function reopen(server: ReturnType<typeof stubServer>) {
  component = mount(ApplicationChatPage, {
    target: document.body,
    props: { applicationId: 'app' }
  });
  await vi.waitFor(() => expect(server.calls(EVENTS_URL)).toHaveLength(1));
  await flush();
}

const button = (label: string) =>
  [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);

/** How many times a text is shown in the thread; screen-reader announcements aside. */
function shown(text: string) {
  const page = document.body.cloneNode(true) as HTMLElement;
  page.querySelectorAll('[aria-live]').forEach((live) => live.remove());
  return page.textContent!.split(text).length - 1;
}

describe('Following a running turn through the API client', () => {
  it('reads the turn events from the start with a plain GET and delivers each once', async () => {
    const server = stubServer({ threads: [] });
    const received: ChatTurnEvent[] = [];
    const following = chatApi.followTurn('turn-1', (event) => received.push(event));
    await vi.waitFor(() => expect(server.streams).toHaveLength(1));
    const [stream] = server.streams;
    stream.emit({ type: 'message', message: question });
    stream.emit({ type: 'message', message: answer });
    stream.emit({ type: 'done', application, checkpoints: [] });
    stream.close();
    await following;

    const [, init] = server.calls(EVENTS_URL)[0];
    expect(init?.body).toBeUndefined();
    expect(init?.headers).toEqual({ Accept: 'text/event-stream' });
    expect(received.map((event) => event.type)).toEqual(['message', 'message', 'done']);
  });

  it('reports a turn that already ended as a 404 instead of waiting for events', async () => {
    stubServer({ threads: [], events: 404 });
    const error = await chatApi.followTurn('turn-1', () => {}).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, message: 'Turno não encontrado.' });
  });

  it('stops listening when its signal aborts, without asking the server to stop the turn', async () => {
    const server = stubServer({ threads: [] });
    const received: ChatTurnEvent[] = [];
    const listening = new AbortController();
    const following = chatApi
      .followTurn('turn-1', (event) => received.push(event), listening.signal)
      .catch((err: unknown) => err);
    await vi.waitFor(() => expect(server.streams).toHaveLength(1));
    server.streams[0].emit({ type: 'message', message: question });
    await vi.waitFor(() => expect(received).toHaveLength(1));

    listening.abort();
    const error = await following;
    // The abort stays an abort: it is not turned into the "server is offline" message.
    expect(error).not.toBeInstanceOf(ApiError);
    expect((error as Error).name).toBe('AbortError');
    expect(server.calls(STOP_URL, 'POST')).toHaveLength(0);
  });
});

describe('Reopening a chat whose turn is still running', () => {
  it('follows the active turn, shows replayed messages once and settles on done', async () => {
    const server = stubServer({
      threads: [{ messages: [question], checkpoints: [], activeTurnId: 'turn-1' }]
    });
    await reopen(server);
    expect(button('Parar')).toBeDefined();
    expect(document.title).toContain('Trabalhando');

    const [stream] = server.streams;
    // The server replays the turn from its first event: the stored question comes again.
    stream.emit({ type: 'message', message: question });
    stream.emit({ type: 'status', stage: 'thinking', message: 'Pensando…' });
    stream.emit({ type: 'message', message: { ...answer, text: 'Resposta parcial' } });
    stream.emit({ type: 'message', message: answer });
    await vi.waitFor(() => expect(shown(answer.text)).toBe(1));
    expect(shown(question.text)).toBe(1);
    expect(shown('Resposta parcial')).toBe(0);

    stream.emit({ type: 'done', application, checkpoints: [] });
    stream.close();
    await vi.waitFor(() => expect(button('Parar')).toBeUndefined());
    expect(document.title).not.toContain('Trabalhando');
    expect(shown(question.text)).toBe(1);
    expect(shown(answer.text)).toBe(1);
    // The done event said how the turn ended: the thread is not read again.
    expect(server.threadReads()).toBe(1);
  });

  it('shows the error of a turn that failed and lets the user try again', async () => {
    const server = stubServer({
      threads: [{ messages: [question], checkpoints: [], activeTurnId: 'turn-1' }]
    });
    await reopen(server);
    server.streams[0].emit({ type: 'error', message: 'A IA não respondeu.' });
    server.streams[0].close();

    const alert = await vi.waitFor(() => {
      const found = document.querySelector('[role="alert"]');
      expect(found?.textContent).toContain('A IA não respondeu.');
      return found!;
    });
    expect(button('Parar')).toBeUndefined();

    [...alert.querySelectorAll('button')]
      .find((item) => item.textContent?.trim() === 'Tentar de novo')!
      .click();
    await vi.waitFor(() => expect(server.calls(CHAT_URL, 'POST')).toHaveLength(1));
    const [, init] = server.calls(CHAT_URL, 'POST')[0];
    expect(JSON.parse(String(init?.body))).toMatchObject({ retry: true });
  });

  it('reads the thread again when the turn ended before the page came back', async () => {
    const error = vi.spyOn(toast, 'error');
    const server = stubServer({
      threads: [
        { messages: [question], checkpoints: [], activeTurnId: 'turn-1' },
        { messages: [question, answer], checkpoints: [] }
      ],
      events: 404
    });
    component = mount(ApplicationChatPage, {
      target: document.body,
      props: { applicationId: 'app' }
    });

    await vi.waitFor(() => expect(shown(answer.text)).toBe(1));
    expect(server.threadReads()).toBe(2);
    expect(button('Parar')).toBeUndefined();
    expect(document.title).not.toContain('Trabalhando');
    expect(error).not.toHaveBeenCalled();
  });

  it('stops a followed turn on the server when the user presses Parar', async () => {
    const server = stubServer({
      threads: [
        { messages: [question], checkpoints: [], activeTurnId: 'turn-1' },
        { messages: [question], checkpoints: [] }
      ]
    });
    await reopen(server);

    button('Parar')!.click();
    await vi.waitFor(() => expect(server.calls(STOP_URL, 'POST')).toHaveLength(1));
    expect(server.signals[0].aborted).toBe(true);
    await vi.waitFor(() => expect(button('Parar')).toBeUndefined());
  });

  it('leaves the turn running on the server when the page closes', async () => {
    const told = vi.spyOn(toast, 'withAction').mockReturnValue(1);
    const server = stubServer({
      threads: [{ messages: [question], checkpoints: [], activeTurnId: 'turn-1' }]
    });
    await reopen(server);

    await unmount(component!);
    component = null;
    await flush();
    expect(server.calls(STOP_URL, 'POST')).toHaveLength(0);
    expect(server.signals[0].aborted).toBe(false);

    // The closed page no longer shows anything, but still says how the turn ended.
    server.streams[0].emit({ type: 'done', application, checkpoints: [] });
    await vi.waitFor(() =>
      expect(told).toHaveBeenCalledWith(
        'A IA terminou: Desenvolvedora',
        'success',
        expect.objectContaining({ label: 'Abrir' })
      )
    );
    expect(server.calls(STOP_URL, 'POST')).toHaveLength(0);
  });
});
