// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import {
  DEFAULT_MODEL_CHOICE,
  type ApplicationDetail,
  type ApplicationSummary,
  type SettingsResponse,
  type ChatMessage,
  type ChatTurnEvent,
  type FullProfile
} from '@contrate-me/shared';
import { setPendingChatStart } from '../../features/chat/state/chat-launch.js';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import * as readiness from '../../lib/readiness.js';
import { router } from '../../lib/router.svelte.js';
import { toast } from '../../lib/toast.svelte.js';
import ApplicationChatPage from '../../pages/ApplicationChatPage.svelte';
import OverviewPage from '../../pages/OverviewPage.svelte';

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
  Element.prototype.getAnimations ??= () => [];
  Element.prototype.scrollTo ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  appState.applications = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function settle() {
  for (let i = 0; i < 5; i++) {
    await tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  flushSync();
}

describe('Overview next actions', () => {
  it('opens the chat to write the résumé of an analysed application', async () => {
    appState.applications = [
      {
        id: 'app',
        jobTitle: 'Desenvolvedora',
        companyName: null,
        status: 'analyzed',
        tracking: { status: 'not_submitted', submittedAt: null },
        updatedAt: '2026-12-15T10:00:00.000Z'
      } as unknown as ApplicationSummary
    ];
    vi.spyOn(appState, 'loadApplications').mockResolvedValue();
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fetch = vi.spyOn(globalThis, 'fetch');
    component = mount(OverviewPage, { target: document.body });
    await settle();

    [...document.querySelectorAll('button')]
      .find((item) => item.textContent?.trim() === 'Gerar currículo')!
      .click();
    await settle();
    expect(navigate).toHaveBeenCalledWith('/applications/app');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('Leaving a new chat', () => {
  /** Opens a new chat whose first turn created the application and is still running. */
  async function startChat() {
    vi.spyOn(appState, 'loadProfile').mockResolvedValue(null as unknown as FullProfile);
    vi.spyOn(appState, 'loadSettings').mockResolvedValue({
      defaultModel: DEFAULT_MODEL_CHOICE.model,
      defaultReasoning: DEFAULT_MODEL_CHOICE.reasoning
    } as SettingsResponse);
    vi.spyOn(appState, 'missingKeys').mockReturnValue([]);
    vi.spyOn(readiness, 'evaluateProfileReadiness').mockReturnValue({
      isReadyForApplications: true,
      percent: 100,
      missingLabels: []
    } as unknown as ReturnType<typeof readiness.evaluateProfileReadiness>);
    const list = vi.spyOn(appState, 'loadApplications').mockResolvedValue();
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    let emit!: (event: ChatTurnEvent) => void;
    let signal!: AbortSignal;
    vi.spyOn(api, 'startChat').mockImplementation((_, onEvent, turnSignal) => {
      emit = onEvent;
      signal = turnSignal!;
      return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      );
    });
    setPendingChatStart('Vaga de desenvolvimento');
    component = mount(ApplicationChatPage, {
      target: document.body,
      props: { applicationId: null }
    });
    await settle();
    const message = {
      id: 'm1',
      applicationId: 'app',
      role: 'user',
      text: 'Vaga de desenvolvimento',
      cards: [],
      references: [],
      status: 'complete',
      createdAt: '2026-12-15T10:00:00.000Z'
    } as unknown as ChatMessage;
    emit({ type: 'message', message });
    await settle();
    return { list, navigate, signal, emit };
  }

  async function leave() {
    await unmount(component!);
    component = null;
    await settle();
  }

  it('leaves the first turn running and tells how it ended, without navigating', async () => {
    const getApplication = vi
      .spyOn(api, 'getApplication')
      .mockResolvedValue({ id: 'app' } as ApplicationDetail);
    vi.spyOn(api, 'getChat').mockResolvedValue({ messages: [], checkpoints: [] });
    vi.spyOn(api, 'getApplicationUsage').mockResolvedValue({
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
    const stop = vi.spyOn(api, 'stopTurn').mockResolvedValue({ ok: true });
    const told = vi.spyOn(toast, 'withAction').mockReturnValue(1);
    const { list, navigate, signal, emit } = await startChat();
    await leave();

    expect(signal.aborted).toBe(false);
    expect(stop).not.toHaveBeenCalled();
    expect(getApplication).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    // The application exists, so the list still learns about it.
    expect(list).toHaveBeenCalledWith(true);

    const application = { id: 'app', jobTitle: 'Desenvolvedora' } as ApplicationDetail;
    emit({ type: 'done', application, checkpoints: [] });
    expect(told).toHaveBeenCalledWith(
      'A IA terminou: Desenvolvedora',
      'success',
      expect.objectContaining({ label: 'Abrir' })
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it('follows the running turn of an application it opens, and stops it on the server', async () => {
    await startChat();
    await leave();
    vi.spyOn(api, 'getApplication').mockResolvedValue({
      id: 'app',
      jobTitle: 'Desenvolvedora',
      status: 'analyzed',
      tracking: {}
    } as ApplicationDetail);
    vi.spyOn(api, 'getApplicationUsage').mockResolvedValue({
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
    vi.spyOn(api, 'getChat').mockResolvedValue({
      messages: [],
      checkpoints: [],
      activeTurnId: 'turn-1'
    });
    const stop = vi.spyOn(api, 'stopTurn').mockResolvedValue({ ok: true });
    const follow = vi
      .spyOn(api, 'followTurn')
      .mockImplementation(
        (_id, _onEvent, signal) =>
          new Promise((_, reject) =>
            signal!.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            )
          )
      );
    component = mount(ApplicationChatPage, {
      target: document.body,
      props: { applicationId: 'app' }
    });
    await settle();
    expect(follow).toHaveBeenCalledWith('turn-1', expect.any(Function), expect.any(AbortSignal));
    expect(document.title).toContain('Trabalhando');
    [...document.querySelectorAll('button')]
      .find((item) => item.textContent?.trim() === 'Parar')!
      .click();
    await settle();
    expect(stop).toHaveBeenCalledWith('turn-1');
    expect(document.title).not.toContain('Trabalhando');
  });

  it('does not navigate when the page closes while a stopped chat is being adopted', async () => {
    let answer!: (detail: ApplicationDetail) => void;
    const getApplication = vi
      .spyOn(api, 'getApplication')
      .mockReturnValue(new Promise((resolve) => (answer = resolve)));
    vi.spyOn(api, 'getChat').mockResolvedValue({ messages: [], checkpoints: [] });
    vi.spyOn(api, 'getApplicationUsage').mockResolvedValue({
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
    vi.spyOn(api, 'stopTurn').mockResolvedValue({ ok: true });
    const { navigate } = await startChat();
    [...document.querySelectorAll('button')]
      .find((item) =>
        /parar|interromper/i.test(item.getAttribute('aria-label') ?? item.textContent ?? '')
      )!
      .click();
    await settle();
    expect(getApplication).toHaveBeenCalledWith('app');
    await leave();
    answer({ id: 'app' } as ApplicationDetail);
    await settle();
    expect(navigate).not.toHaveBeenCalled();
  });
});
