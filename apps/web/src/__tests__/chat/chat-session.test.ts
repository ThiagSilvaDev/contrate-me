// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_MODEL_CHOICE,
  EMPTY_TRACKING,
  type ChatMessage,
  type ChatThread,
  type ChatTurnEvent,
  type FullProfile,
  type SettingsResponse
} from '@vitfolio/shared';
import {
  setPendingChatAction,
  setPendingChatStart
} from '../../features/chat/state/chat-launch.js';
import { INTERVIEW_QUESTION } from '../../features/chat/state/chat-model.js';
import {
  ChatSession,
  RECONNECT_DELAYS_MS,
  type ChatSessionView
} from '../../features/chat/state/chat-session.svelte.js';
import { api } from '../../lib/api/index.js';
import { ApiError } from '../../lib/api/http.js';
import { appState } from '../../lib/app-state.svelte.js';
import * as readiness from '../../lib/readiness.js';
import { router } from '../../lib/router.svelte.js';
import { session as signIn } from '../../lib/session.svelte.js';
import { toast } from '../../lib/toast.svelte.js';
import { buildApplicationDetail, buildPlan } from '../fixtures.js';

// The session's turn lifecycle without a page: following, reconnecting and stopping.

type OnEvent = (event: ChatTurnEvent) => void;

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

const question = chatMessage('m1', 'user', 'Pergunta');
const answer = chatMessage('m2', 'assistant', 'Resposta');
const offline = () => new ApiError('offline', 0, 'OFFLINE');

const view: ChatSessionView = {
  scrollToBottom: async () => {},
  followMessages: async () => {},
  focusComposer: () => {},
  focusAction: () => {}
};

/** A session on application `app` whose thread has a turn still running. */
async function sessionFollowingTurn(
  follow: (onEvent: OnEvent, signal: AbortSignal | undefined) => Promise<void>,
  threads: ChatThread[] = [{ messages: [question], checkpoints: [], activeTurnId: 'turn-1' }]
) {
  let reads = 0;
  vi.spyOn(api, 'getApplication').mockResolvedValue(application);
  vi.spyOn(api, 'getApplicationUsage').mockResolvedValue({
    applicationId: 'app',
    totals: {
      calls: 2,
      failedCalls: 0,
      abortedCalls: 0,
      retriedCalls: 0,
      promptTokens: 1000,
      cachedTokens: 0,
      completionTokens: 200,
      reasoningTokens: 0,
      estCostMicros: 540,
      estCostUsd: 0.00054
    },
    rows: [],
    pricingAsOf: '2026-12-19'
  });
  vi.spyOn(api, 'getChat').mockImplementation(
    async () => threads[Math.min(reads++, threads.length - 1)]
  );
  const followTurn = vi
    .spyOn(api, 'followTurn')
    .mockImplementation((_turnId, onEvent, signal) => follow(onEvent, signal));
  const session = new ChatSession({ routeId: () => 'app', view });
  await session.load('app');
  return { session, followTurn, threadReads: () => reads };
}

beforeEach(() => {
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

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ChatSession turn lifecycle', () => {
  it('follows the active turn of a reopened chat until it is done', async () => {
    let emit!: OnEvent;
    let finish!: () => void;
    const { session, followTurn } = await sessionFollowingTurn(
      (onEvent) =>
        new Promise<void>((resolve) => {
          emit = onEvent;
          finish = resolve;
        })
    );
    expect(followTurn).toHaveBeenCalledWith(
      'turn-1',
      expect.any(Function),
      expect.any(AbortSignal)
    );
    expect(session.running).toBe(true);

    emit({ type: 'message', message: question });
    emit({ type: 'message', message: answer });
    emit({ type: 'done', application, checkpoints: [] });
    finish();
    await vi.waitFor(() => expect(session.running).toBe(false));
    expect(session.messages.map(({ id }) => id)).toEqual(['m1', 'm2']);
    expect(session.announcement).toBe('Resposta');
  });

  it('reconnects with backoff after the connection drops and settles on the replay', async () => {
    vi.useFakeTimers();
    const error = vi.spyOn(toast, 'error');
    let calls = 0;
    const { session, followTurn } = await sessionFollowingTurn(async (onEvent) => {
      calls++;
      onEvent({ type: 'message', message: question });
      if (calls === 1) throw offline();
      onEvent({ type: 'message', message: answer });
      onEvent({ type: 'done', application, checkpoints: [] });
    });

    await vi.waitFor(() => expect(session.progress?.text).toBe('Reconectando…'));
    expect(followTurn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAYS_MS[0]);
    await vi.waitFor(() => expect(session.running).toBe(false));
    expect(followTurn).toHaveBeenCalledTimes(2);
    expect(session.messages.map(({ id }) => id)).toEqual(['m1', 'm2']);
    expect(error).not.toHaveBeenCalled();
  });

  it('reads the thread again when the server restarts in the middle of an answer', async () => {
    vi.useFakeTimers();
    const error = vi.spyOn(toast, 'error');
    let calls = 0;
    const { session, followTurn } = await sessionFollowingTurn(
      async (onEvent) => {
        calls++;
        // A server that is stopping cuts the connection.
        if (calls === 1) {
          onEvent({ type: 'message', message: question });
          throw offline();
        }
        // Until another one starts, the proxy answers in its place.
        if (calls === 2) throw new ApiError('Bad gateway', 502);
        // The new one does not know the turn.
        throw new ApiError('Esta resposta já terminou.', 404);
      },
      [
        { messages: [question], checkpoints: [], activeTurnId: 'turn-1' },
        { messages: [{ ...question, status: 'interrupted' }], checkpoints: [] }
      ]
    );

    await vi.waitFor(() => expect(session.progress?.text).toBe('Reconectando…'));
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAYS_MS[0] + RECONNECT_DELAYS_MS[1]);
    await vi.waitFor(() => expect(session.running).toBe(false));
    await vi.waitFor(() => expect(session.messages.at(-1)?.status).toBe('interrupted'));
    expect(followTurn).toHaveBeenCalledTimes(3);
    expect(error).not.toHaveBeenCalled();
  });

  it('gives up after the last retry and says the answer ended early', async () => {
    vi.useFakeTimers();
    const error = vi.spyOn(toast, 'error');
    let calls = 0;
    const { session, followTurn } = await sessionFollowingTurn(async (onEvent) => {
      if (calls++ === 0) onEvent({ type: 'message', message: question });
      throw offline();
    });

    for (const delay of RECONNECT_DELAYS_MS) await vi.advanceTimersByTimeAsync(delay);
    await vi.waitFor(() => expect(session.running).toBe(false));
    expect(followTurn).toHaveBeenCalledTimes(RECONNECT_DELAYS_MS.length + 1);
    expect(error).toHaveBeenCalledWith(
      'A resposta terminou antes da hora. Confira o que ficou salvo e tente de novo.'
    );
  });

  it('reads the thread again, quietly, when the turn ended before the page came back', async () => {
    const error = vi.spyOn(toast, 'error');
    const { session, threadReads } = await sessionFollowingTurn(async () => {
      throw new ApiError('Turno não encontrado.', 404);
    }, [
      { messages: [question], checkpoints: [], activeTurnId: 'turn-1' },
      { messages: [question, answer], checkpoints: [] }
    ]);

    await vi.waitFor(() => expect(session.messages).toHaveLength(2));
    expect(threadReads()).toBe(2);
    expect(session.running).toBe(false);
    expect(error).not.toHaveBeenCalled();
  });

  it('asks the server to stop and marks the stopped message as interrupted', async () => {
    const stopTurn = vi.spyOn(api, 'stopTurn').mockResolvedValue({ ok: true });
    let signal: AbortSignal | undefined;
    const { session } = await sessionFollowingTurn(
      (_onEvent, turnSignal) =>
        new Promise<void>((_resolve, reject) => {
          signal = turnSignal;
          turnSignal?.addEventListener('abort', () => reject(turnSignal.reason));
        }),
      [
        { messages: [question], checkpoints: [], activeTurnId: 'turn-1' },
        { messages: [question], checkpoints: [] }
      ]
    );

    session.stop();
    expect(stopTurn).toHaveBeenCalledWith('turn-1');
    expect(signal?.aborted).toBe(true);
    await vi.waitFor(() => expect(session.running).toBe(false));
    await vi.waitFor(() => expect(session.messages.at(-1)?.status).toBe('interrupted'));
    expect(session.announcement).toBe('Resposta interrompida.');
  });

  it('loads per-application usage and refreshes it once a turn ends', async () => {
    const usageSpy = vi
      .spyOn(api, 'getApplicationUsage')
      .mockResolvedValueOnce({
        applicationId: 'app',
        totals: {
          calls: 2,
          failedCalls: 0,
          abortedCalls: 0,
          retriedCalls: 0,
          promptTokens: 1000,
          cachedTokens: 0,
          completionTokens: 200,
          reasoningTokens: 0,
          estCostMicros: 50_000,
          estCostUsd: 0.05
        },
        rows: [],
        pricingAsOf: '2026-12-19'
      })
      .mockResolvedValueOnce({
        applicationId: 'app',
        totals: {
          calls: 5,
          failedCalls: 0,
          abortedCalls: 0,
          retriedCalls: 0,
          promptTokens: 3000,
          cachedTokens: 500,
          completionTokens: 600,
          reasoningTokens: 0,
          estCostMicros: 120_000,
          estCostUsd: 0.12
        },
        rows: [],
        pricingAsOf: '2026-12-19'
      });

    vi.spyOn(api, 'getApplication').mockResolvedValue(application);
    vi.spyOn(api, 'getChat').mockResolvedValue({
      messages: [question],
      checkpoints: [],
      activeTurnId: 'turn-1'
    });
    let emit!: OnEvent;
    let finish!: () => void;
    vi.spyOn(api, 'followTurn').mockImplementation(
      (_turnId, onEvent) =>
        new Promise<void>((resolve) => {
          emit = onEvent;
          finish = resolve;
        })
    );

    const session = new ChatSession({ routeId: () => 'app', view });
    await session.load('app');
    await vi.waitFor(() => expect(session.usage?.totals.calls).toBe(2));

    emit({ type: 'done', application, checkpoints: [] });
    finish();
    await vi.waitFor(() => expect(session.usage?.totals.calls).toBe(5));
    expect(session.usage?.totals.estCostMicros).toBe(120_000);
    expect(usageSpy).toHaveBeenCalledTimes(2);
  });
});

describe('ChatSession without a provider key', () => {
  afterEach(() => {
    signIn.user = null;
  });

  it.each([
    ['admin', 'Falta a chave da API (DeepSeek) no servidor. Defina a chave no ambiente'],
    ['member', 'fale com quem administra o app']
  ] as const)('tells an %s what they can do', (role, message) => {
    vi.spyOn(appState, 'missingKeys').mockReturnValue(['deepseek']);
    signIn.user = { id: 'u1', email: 'ana@example.com', name: '', role };
    const session = new ChatSession({ routeId: () => null, view });
    expect(session.blockedReason).toContain(message);
  });
});

describe('ChatSession job source', () => {
  it('sends the chosen source with the job, and keeps it when nothing was stored', async () => {
    setPendingChatStart('Vaga de desenvolvimento', 'gupy');
    const startChat = vi.spyOn(api, 'startChat').mockRejectedValue(new ApiError('Sem saldo', 402));
    const session = new ChatSession({ routeId: () => null, view });
    await session.load(null);
    await vi.waitFor(() => expect(session.localError?.message).toBe('Sem saldo'));
    expect(startChat.mock.calls[0]![0]).toMatchObject({
      text: 'Vaga de desenvolvimento',
      source: 'gupy'
    });
    expect(session.jobSource).toBe('gupy');

    session.jobSource = null;
    await session.send('job', 'Vaga de desenvolvimento');
    expect(startChat.mock.calls[1]![0]).not.toHaveProperty('source');
  });

  it('saves a change on an existing application, and only shows what was saved', async () => {
    const save = vi
      .spyOn(api, 'updateApplicationSource')
      .mockResolvedValueOnce({ source: 'linkedin' })
      .mockRejectedValueOnce(new Error('Sem conexão'));
    const failed = vi.spyOn(toast, 'error').mockReturnValue(1);
    const { session } = await sessionFollowingTurn(async () => {}, [
      { messages: [question, answer], checkpoints: [] }
    ]);
    await session.setSource('linkedin');
    expect(save).toHaveBeenCalledWith('app', 'linkedin');
    expect(session.application?.source).toBe('linkedin');

    await session.setSource(null);
    expect(failed).toHaveBeenCalledWith('Sem conexão');
    expect(session.application?.source).toBe('linkedin');
  });

  it('saves quick choices one after the other and keeps the last one', async () => {
    const answers: (() => void)[] = [];
    const save = vi
      .spyOn(api, 'updateApplicationSource')
      .mockImplementation(
        (_id, source) => new Promise((resolve) => answers.push(() => resolve({ source })))
      );
    const { session } = await sessionFollowingTurn(async () => {}, [
      { messages: [question, answer], checkpoints: [] }
    ]);
    const first = session.setSource('gupy');
    // Back to what is still saved: not a repeated choice, because the first is on its way.
    const second = session.setSource(null);
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    expect(save.mock.calls).toEqual([['app', 'gupy']]);
    answers[0]!();
    await first;
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]!();
    await second;
    expect(save.mock.calls).toEqual([
      ['app', 'gupy'],
      ['app', null]
    ]);
    expect(session.application?.source).toBeNull();
  });
});

describe('ChatSession after the résumé is ready', () => {
  const ready = buildApplicationDetail({
    status: 'generated',
    hasPdf: true,
    pdfMatchesPlan: true,
    tailoringPlan: buildPlan(),
    updatedAt: new Date().toISOString()
  });
  const open = async (messages: ChatMessage[] = [question, answer], detail = ready) => {
    vi.spyOn(api, 'getApplication').mockResolvedValue(detail);
    vi.spyOn(api, 'getChat').mockResolvedValue({ messages, checkpoints: [] });
    const session = new ChatSession({ routeId: () => 'app', view });
    await session.load('app');
    return session;
  };
  const main = (session: ChatSession) => session.actions.find(({ primary }) => primary)?.id;

  it('goes from the download to registering that it was sent', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const submittedAt = new Date().toISOString();
    const save = vi
      .spyOn(api, 'updateApplicationTracking')
      .mockResolvedValue({ ...EMPTY_TRACKING, submittedAt });
    const told = vi.spyOn(toast, 'withAction').mockReturnValue(1);
    const session = await open();
    expect(main(session)).toBe('download');
    expect(session.note).toBeNull();

    await session.runAction('download');
    expect(click).toHaveBeenCalledOnce();
    expect(main(session)).toBe('mark_sent');
    expect(session.note).toContain('Já enviou o currículo?');

    await session.runAction('mark_sent');
    expect(save).toHaveBeenCalledWith('app', { status: 'submitted' });
    expect(session.application?.tracking.submittedAt).toBe(submittedAt);
    expect(main(session)).toBe('update_status');
    expect(session.note).toContain('lembramos você no Início');
    expect(told).toHaveBeenCalledWith(
      'Candidatura marcada como enviada.',
      'success',
      expect.objectContaining({ label: 'Desfazer' }),
      session.note
    );
  });

  it('prepares the interview when it was asked for elsewhere, and only once', async () => {
    const send = vi.spyOn(api, 'sendChat').mockResolvedValue();
    setPendingChatAction('app', 'interview');
    await open();
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    expect(send.mock.calls[0]![1]).toMatchObject({ text: INTERVIEW_QUESTION, intent: 'question' });

    setPendingChatAction('app', 'interview');
    await open([chatMessage('m1', 'user', INTERVIEW_QUESTION), answer]);
    // Chosen for another conversation: it does not wait for that one.
    setPendingChatAction('other', 'interview');
    await open();
    expect(send).toHaveBeenCalledOnce();
  });
});
