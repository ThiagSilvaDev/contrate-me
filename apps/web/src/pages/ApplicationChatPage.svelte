<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import {
    DEFAULT_MODEL_CHOICE,
    DEFAULT_RESUME_SECTION_ORDER,
    PROVIDER_LABELS,
    undoneChanges,
    type ApplicationDetail,
    type ApplicationTrackingStatus,
    type ChatCheckpoint,
    type ChatCommand,
    type ChatIntent,
    type ChatManualItemsInput,
    type ChatMessage,
    type ChatMutationResult,
    type ChatStage,
    type ChatTurnEvent,
    type FullProfile,
    type ModelChoice,
    type RequirementFocus
  } from '@contrate-me/shared';
  import { ArrowDown, ArrowLeft, ExternalLink, FileText } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { ScrollArea } from '$lib/components/ui/scroll-area/index.js';
  import * as Sheet from '$lib/components/ui/sheet/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import ErrorAlert from '../components/ui/ErrorAlert.svelte';
  import ApplicationStatusMenu from '../features/applications/ApplicationStatusMenu.svelte';
  import {
    rememberRunningStart,
    runningStart,
    takePendingChatStart
  } from '../features/chat/chat-launch.js';
  import {
    chatActions,
    chatPhase,
    changedItemIdsOf,
    documentsStale,
    pipelineStep,
    isJobUrl,
    isLongText,
    latestDocumentsMessageId,
    ONE_PAGE_INSTRUCTION,
    openQuestionsMessageId,
    prioritiesInstruction,
    redoTarget,
    replyTexts,
    latestChangesCard,
    STAGE_FALLBACK,
    suggestionApplied,
    TEXT_MODES,
    timeDivider,
    upsertMessage,
    type ChatActionId,
    type TextMode
  } from '../features/chat/chat-model.js';
  import ChatActionBar from '../features/chat/ChatActionBar.svelte';
  import ChatComposer from '../features/chat/ChatComposer.svelte';
  import ChatProgress from '../features/chat/ChatProgress.svelte';
  import ExportCheckDialog from '../features/chat/ExportCheckDialog.svelte';
  import { loadDrafts, saveDrafts } from '../features/chat/draft-store.js';
  import {
    chatTitle,
    isOnScreen,
    notifyTurnEnded,
    resetTitle,
    setOnScreen,
    type TurnOutcome
  } from '../features/chat/turn-alerts.js';
  import { exportCheck } from '../features/chat/export-check.js';
  import { expectedSeconds, rememberStage } from '../features/chat/stage-timing.js';
  import ModelSelector from '../components/ui/ModelSelector.svelte';
  import ChatMessageItem from '../features/chat/ChatMessageItem.svelte';
  import ChatSidePanel, { type SideTab } from '../features/chat/ChatSidePanel.svelte';
  import type { PreviewItem } from '../features/chat/preview-marks.js';
  import { api } from '../lib/api/index.js';
  import type { ChatTurnPayload } from '../lib/api/chat.js';
  import { ApiError } from '../lib/api/http.js';
  import { appState } from '../lib/app-state.svelte.js';
  import { confirmDialog } from '../lib/confirm.svelte.js';
  import { evaluateProfileReadiness } from '../lib/readiness.js';
  import { router } from '../lib/router.svelte.js';
  import { toast } from '../lib/toast.svelte.js';
  import { registerUnsavedGuard } from '../lib/unsaved-guard.svelte.js';

  const EMPTY_PASSAGE: Record<ChatIntent, string> = { edit: '', question: '' };
  /** Waits between tries to follow a turn again after the connection dropped. */
  const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000, 15_000];
  const DESKTOP_MEDIA_QUERY = '(min-width: 1280px)';

  function matchesDesktop(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  }

  interface Props {
    applicationId: string | null;
  }

  let { applicationId }: Props = $props();

  // The application this page shows; a new chat adopts the one its first message creates.
  let loadedId = $state<string | null>(null);
  let application = $state<ApplicationDetail | null>(null);
  let messages = $state<ChatMessage[]>([]);
  let checkpoints = $state<ChatCheckpoint[]>([]);
  let loading = $state(true);
  let loadError = $state('');

  let model = $state<ModelChoice>(DEFAULT_MODEL_CHOICE);
  /** What was typed for each purpose; closing a field keeps its text. */
  type TextDrafts = Record<TextMode, string>;
  const emptyDrafts = (): TextDrafts => ({ job: '', edit: '', question: '' });
  let drafts = $state<TextDrafts>(emptyDrafts());
  /** What was typed about a résumé passage, by item. */
  let passageDrafts = $state<Record<string, Record<ChatIntent, string>>>({});
  /** The text field open over the actions, if any. */
  let openIntent = $state<ChatIntent | null>(null);
  /** Answers being typed, by message and question: ids repeat in a new round. */
  let answerDrafts = $state<Record<string, Record<string, string>>>({});
  let running = $state(false);
  /** Undoing, restoring or saving an edit: short requests that also change the plan. */
  let mutating = $state(false);
  const busy = $derived(running || mutating);
  /** What the running turn is doing, and since when. */
  let progress = $state.raw<{
    stage: ChatStage;
    text: string;
    startedAt: number;
    expected: number | null;
    /** The server reported this stage; until then it is only a placeholder. */
    reported: boolean;
  } | null>(null);
  /** The first message of a new chat, shown until the server stores it. */
  let pendingText = $state<string | null>(null);
  /** A failure before anything was stored (new chats only). */
  let localError = $state<{ message: string; payload: ChatTurnPayload } | null>(null);
  let controller: AbortController | null = null;
  let runningTurnId: string | null = null;
  /** The stop on its way to the server. */
  let stopping: Promise<unknown> | null = null;
  /** Events read again tell nothing about how long a stage takes. */
  let timingStages = true;
  /** How a turn ended while the tab was out of sight. */
  let unseen = $state<TurnOutcome | null>(null);
  /** The résumé changed while phones had it closed. */
  let panelNews = $state(false);
  /** Requirement priorities changed after the draft, which does not follow them yet. */
  let prioritiesPending = $state(false);

  let selectedItem = $state<PreviewItem | null>(null);
  /** Changed items the preview still has to scroll to and flash. */
  let revealItemIds = $state.raw<string[] | null>(null);
  let sideTab = $state<SideTab>('resume');
  let sheetOpen = $state(false);
  let isDesktop = $state(matchesDesktop());
  let editing = $state<{ item: PreviewItem; text: string } | null>(null);

  let scrollViewport = $state<HTMLElement | null>(null);
  /** The reader scrolled up from the latest message. */
  let awayFromBottom = $state(false);
  /** New messages keep the end in view until the reader scrolls up. */
  let following = true;
  /** Read out by screen readers when a message arrives; the thread itself is not live. */
  let announcement = $state('');
  let exportCheckOpen = $state(false);
  let composer = $state<ReturnType<typeof ChatComposer>>();
  let actionBar = $state<ReturnType<typeof ChatActionBar>>();

  const profile = $derived<FullProfile | null>(appState.profile);
  const readiness = $derived(evaluateProfileReadiness(profile));
  const missingKeys = $derived(
    appState.missingKeys(model.model).map((provider) => PROVIDER_LABELS[provider])
  );
  const blockedReason = $derived(
    missingKeys.length
      ? `Configure a chave da API (${missingKeys.join(' e ')}) em Configurações ou escolha outro modelo.`
      : !readiness.isReadyForApplications
        ? 'Complete seu Perfil mestre para usar a IA.'
        : null
  );
  const phase = $derived(chatPhase(application));
  const lastChanges = $derived(latestChangesCard(messages));
  const undone = $derived(undoneChanges(messages));
  const NONE_UNDONE: ReadonlySet<number> = new Set();
  const changedIds = $derived(changedItemIdsOf(lastChanges));
  const openQuestionsId = $derived(openQuestionsMessageId(messages, application));
  const actions = $derived(chatActions(application, Boolean(openQuestionsId)));
  // The sheet shows what was new.
  $effect(() => {
    if (sheetOpen && sideTab === 'resume') panelNews = false;
  });
  const textMode = $derived<TextMode | null>(
    // An application still loading is not a new one.
    phase === 'new' ? (loading || loadedId ? null : 'job') : openIntent
  );
  const defaultSectionOrder = $derived(
    appState.settings?.defaultSectionOrder ?? DEFAULT_RESUME_SECTION_ORDER
  );
  const lastMessageId = $derived(messages.at(-1)?.id ?? null);
  const replies = $derived(replyTexts(messages));
  /** Nothing sent yet: the greeting and the message box sit in the middle of the page. */
  const isEmpty = $derived(
    !loading && !loadedId && !messages.length && !pendingText && !localError && !running
  );
  const firstName = $derived(
    readiness.isReadyForApplications ? (profile?.basics.fullName.trim().split(/\s+/)[0] ?? '') : ''
  );
  const latestDocumentsId = $derived(latestDocumentsMessageId(messages));
  const editDirty = $derived(Boolean(editing && editing.text.trim() !== editing.item.text.trim()));

  // What is typed survives a reload: it stays in this browser until it is sent.
  $effect(() => {
    const typed = $state.snapshot({
      texts: drafts,
      answers: answerDrafts,
      passages: passageDrafts
    });
    if (!loading && !loadError) saveDrafts(loadedId, typed);
  });

  $effect(() => {
    document.title = chatTitle(application?.jobTitle ?? null, running, unseen);
  });
  $effect(() => setOnScreen(loadedId));

  /** A turn left running goes on at the server, and reports its end wherever the user is. */
  function detachTurn() {
    controller = null;
    runningTurnId = null;
    rememberRunningStart(null);
  }

  function resetState() {
    detachTurn();
    application = null;
    messages = [];
    checkpoints = [];
    drafts = emptyDrafts();
    openIntent = null;
    answerDrafts = {};
    passageDrafts = {};
    running = false;
    mutating = false;
    progress = null;
    pendingText = null;
    localError = null;
    selectedItem = null;
    revealItemIds = null;
    sideTab = 'resume';
    sheetOpen = false;
    editing = null;
    exportCheckOpen = false;
    announcement = '';
    unseen = null;
    panelNews = false;
    prioritiesPending = false;
  }

  // Each load gets a token: a load superseded by another one touches nothing.
  let loadSeq = 0;
  /** Counts turns and plan changes: an older read of the thread must not replace their result. */
  let revision = 0;

  async function load(id: string | null) {
    const token = ++loadSeq;
    // Only a reload leaves one behind; moving between pages forgets it.
    const start = id ? null : runningStart();
    resetState();
    loadedId = id;
    loading = true;
    loadError = '';
    let failed = '';
    let activeTurnId: string | undefined;
    try {
      const [, settings] = await Promise.all([appState.loadProfile(), appState.loadSettings()]);
      const [detail, thread] = id
        ? await Promise.all([api.getApplication(id), api.getChat(id)])
        : [null, null];
      if (token !== loadSeq) return;
      model = {
        model: detail?.modelUsed ?? settings.defaultModel,
        reasoning: detail?.reasoningUsed ?? settings.defaultReasoning
      };
      if (detail && thread) {
        application = detail;
        messages = thread.messages;
        checkpoints = thread.checkpoints;
        activeTurnId = thread.activeTurnId;
      }
      const typed = loadDrafts(id);
      if (typed) {
        drafts = { ...emptyDrafts(), ...typed.texts };
        answerDrafts = typed.answers;
        passageDrafts = typed.passages;
      }
    } catch (err) {
      failed = err instanceof Error ? err.message : 'Erro ao carregar a candidatura.';
    }
    if (token !== loadSeq) return;
    loadError = failed;
    loading = false;
    if (loadError) return;
    await scrollToBottom();
    if (token !== loadSeq) return;
    if (activeTurnId) {
      void followTurn(activeTurnId);
    } else if (!id) {
      const pending = takePendingChatStart();
      if (start?.applicationId && !pending) {
        void router.navigate(`/applications/${encodeURIComponent(start.applicationId)}`, true);
      } else if (start && !pending) {
        pendingText = start.text;
        rememberRunningStart(start);
        void followTurn(start.turnId, start.text);
      } else if (pending && !blockedReason) {
        void send('job', pending);
      } else {
        if (pending) drafts.job = pending;
        await tick();
        composer?.focus();
      }
    } else if (application && !messages.length && !blockedReason) {
      // Captured by the extension (or drafted before the chat): run what is missing.
      void runTurn({ command: 'continue' });
    }
  }

  // Loads on mount and when the route moves to another application. A new chat that
  // created its application already shows it, so adopting its id does not reload.
  $effect(() => {
    const id = applicationId;
    untrack(() => {
      if (id !== loadedId || loading) void load(id);
    });
  });

  async function scrollToBottom() {
    following = true;
    await tick();
    scrollViewport?.scrollTo({
      top: scrollViewport.scrollHeight,
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
  }

  /** Keeps the end in view, unless the reader went back to read something. */
  async function followMessages() {
    if (following) await scrollToBottom();
  }

  $effect(() => {
    const viewport = scrollViewport;
    if (!viewport) return;
    let lastTop = viewport.scrollTop;
    const update = () => {
      awayFromBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight > 160;
      // The page itself only scrolls down, so going up is always the reader.
      if (!awayFromBottom) following = true;
      else if (viewport.scrollTop < lastTop) following = false;
      lastTop = viewport.scrollTop;
    };
    update();
    viewport.addEventListener('scroll', update, { passive: true });
    return () => viewport.removeEventListener('scroll', update);
  });

  function handleEvent(event: ChatTurnEvent) {
    switch (event.type) {
      case 'status':
        setProgress(event.stage, event.message, { at: event.at });
        break;
      case 'message':
        if (event.message.role === 'user') pendingText = null;
        else if (!messages.some(({ id }) => id === event.message.id)) announce(event.message);
        if (event.message.cards.some(({ kind }) => kind === 'changes')) noteResumeChange();
        messages = upsertMessage(messages, event.message);
        if (!loadedId) {
          loadedId = event.message.applicationId;
          const start = runningStart();
          if (start) rememberRunningStart({ ...start, applicationId: loadedId });
        }
        void (event.message.role === 'user' ? scrollToBottom() : followMessages());
        break;
      case 'done': {
        const summaryChanged =
          application?.status !== event.application.status ||
          application?.matchScore !== event.application.matchScore;
        application = event.application;
        checkpoints = event.checkpoints;
        finishStage();
        if (summaryChanged || !applicationId) {
          void appState.loadApplications(true).catch(() => {});
        }
        break;
      }
      case 'error':
        localError = { message: event.message, payload: { text: pendingText ?? '' } };
        break;
    }
  }

  /** The stage that just ended took this long: the next time says what to expect. */
  function finishStage() {
    if (progress?.reported && timingStages) {
      rememberStage(progress.stage, model, (Date.now() - progress.startedAt) / 1000);
    }
  }

  function setProgress(
    stage: ChatStage,
    message = '',
    { reported = true, at }: { reported?: boolean; at?: string } = {}
  ) {
    const text = message || STAGE_FALLBACK[stage];
    if (progress?.stage === stage) {
      progress = {
        ...progress,
        text,
        reported,
        ...(at && !progress.reported ? { startedAt: Date.parse(at) } : {})
      };
      return;
    }
    finishStage();
    progress = {
      stage,
      text,
      startedAt: at ? Date.parse(at) : Date.now(),
      expected: expectedSeconds(stage, model),
      reported
    };
  }

  function announce({ text, cards }: ChatMessage) {
    const error = cards.find((card) => card.kind === 'error');
    // Errors are announced by their own alert.
    if (text && !error) announcement = text;
  }

  /** Reads the application again when a turn ended without saying how it was left. */
  async function refresh(id: string) {
    const token = loadSeq;
    const seen = revision;
    try {
      const [detail, thread] = await Promise.all([api.getApplication(id), api.getChat(id)]);
      if (token !== loadSeq || loadedId !== id || revision !== seen) return;
      application = detail;
      messages = thread.messages;
      checkpoints = thread.checkpoints;
    } catch {
      // What is on screen stays; the next action reports the problem.
    }
  }

  /** Runs a turn; false when the server refused it before anything happened. */
  async function runTurn(payload: ChatTurnPayload): Promise<boolean> {
    if (busy) return false;
    if (blockedReason && payload.command !== 'generate') {
      toast.error(blockedReason);
      return false;
    }
    const turnId = crypto.randomUUID();
    const id = loadedId;
    const body = { ...payload, turnId };
    if (!id) rememberRunningStart({ turnId, text: payload.text ?? '' });
    return trackTurn(turnId, payload, (onEvent, signal) =>
      id ? api.sendChat(id, body, onEvent, signal) : api.startChat(body, onEvent, signal)
    );
  }

  /** Goes back to a turn the server kept running while this page was away. */
  function followTurn(turnId: string, text = ''): Promise<boolean> {
    return trackTurn(
      turnId,
      { text },
      (onEvent, signal) => api.followTurn(turnId, onEvent, signal),
      {
        resumed: true
      }
    );
  }

  function showReconnecting() {
    setProgress(progress?.stage ?? 'thinking', 'Reconectando…');
  }

  /** Reads a turn again after the connection dropped; false when the server stays away. */
  async function reconnect(
    turnId: string,
    onEvent: (event: ChatTurnEvent) => void,
    signal: AbortSignal
  ): Promise<boolean> {
    for (const delay of RECONNECT_DELAYS_MS) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      signal.throwIfAborted();
      try {
        await api.followTurn(turnId, onEvent, signal);
        return true;
      } catch (err) {
        signal.throwIfAborted();
        // It ended while nobody listened: the thread has the result.
        if (err instanceof ApiError && err.status === 404) return true;
      }
    }
    return false;
  }

  async function trackTurn(
    turnId: string,
    payload: ChatTurnPayload,
    open: (onEvent: (event: ChatTurnEvent) => void, signal: AbortSignal) => Promise<void>,
    { resumed = false } = {}
  ): Promise<boolean> {
    let started = resumed;
    let finished = false;
    let failed = false;
    let ended = resumed;
    // The message a stop marks: the one this turn stored, or the one it retries.
    let ownMessageId =
      payload.retry || resumed
        ? messages.filter(({ role }) => role === 'user').at(-1)?.id
        : undefined;
    const turn = new AbortController();
    const onEvent = (event: ChatTurnEvent) => {
      started = true;
      if (event.type === 'done' || event.type === 'error') finished = true;
      if (event.type === 'error') failed = true;
      if (event.type === 'message') {
        if (event.message.role === 'user') ownMessageId = event.message.id;
        failed = event.message.status === 'error';
      }
      // The user went to another page: the turn goes on and only its end matters.
      if (controller !== turn) reportInBackground(event, failed);
      else handleEvent(event);
    };
    running = true;
    revision++;
    progress = null;
    timingStages = !resumed;
    if (payload.command !== 'generate' && (loadedId || payload.command)) {
      setProgress('thinking', '', { reported: false });
    }
    localError = null;
    controller = turn;
    runningTurnId = turnId;
    stopping = null;
    const id = loadedId;
    try {
      try {
        await open(onEvent, turn.signal);
      } catch (err) {
        // Only a connection lost halfway is worth another try.
        const dropped = started && err instanceof ApiError && err.status === 0;
        if (turn.signal.aborted || !dropped) throw err;
        timingStages = false;
        if (controller === turn) showReconnecting();
        ended = await reconnect(turnId, onEvent, turn.signal);
      }
      if (!finished && !ended && controller === turn) {
        toast.error(
          'A resposta terminou antes da hora. Confira o que ficou salvo e tente de novo.'
        );
      }
    } catch (err) {
      if (turn.signal.aborted) {
        // What the server keeps is read below, so the stop has to reach it first.
        await stopping;
        const last = messages.find(({ id: messageId }) => messageId === ownMessageId);
        if (last && controller === turn) {
          messages = upsertMessage(messages, { ...last, status: 'interrupted' });
        }
      } else if (
        controller !== turn ||
        (resumed && err instanceof ApiError && err.status === 404)
      ) {
        // Nobody is looking, or the turn ended before this page came back.
      } else if (!id && !loadedId) {
        localError = {
          message: err instanceof Error ? err.message : 'Não foi possível enviar.',
          payload
        };
      } else {
        toast.error(err instanceof Error ? err.message : 'Não foi possível enviar a mensagem.');
      }
    } finally {
      // A turn superseded by a page switch leaves the new page's state alone.
      if (controller === turn) {
        controller = null;
        runningTurnId = null;
        running = false;
        progress = null;
        if (!id) rememberRunningStart(null);
        if (!loadedId) {
          pendingText = null;
          // Nothing was stored: the job text goes back to the field, to fix or send again.
          if (!drafts.job) drafts.job = payload.text ?? '';
        }
        if (finished && document.hidden) {
          unseen = failed ? 'failed' : 'done';
          notifyTurnEnded(application?.jobTitle ?? 'Nova candidatura', unseen);
        }
        // The actions come back and take room from the conversation.
        void followMessages();
        if (applicationId && loadedId && !finished) {
          await refresh(loadedId);
          // The server may still be marking the message a stop left without a reply.
          const own = messages.find(({ id: messageId }) => messageId === ownMessageId);
          if (turn.signal.aborted && own && own.id === messages.at(-1)?.id) {
            messages = upsertMessage(messages, { ...own, status: 'interrupted' });
          }
        }
        void adoptCreatedApplication();
      }
    }
    return started;
  }

  /** Says how a turn ended to a user who is on another page. */
  function reportInBackground(event: ChatTurnEvent, failed: boolean) {
    if (event.type === 'error') {
      toast.error(event.message);
      return;
    }
    if (event.type !== 'done') return;
    void appState.loadApplications(true).catch(() => {});
    const { id, jobTitle } = event.application;
    notifyTurnEnded(jobTitle, failed ? 'failed' : 'done');
    if (isOnScreen(id)) return;
    toast.withAction(
      failed ? `A IA não conseguiu terminar: ${jobTitle}` : `A IA terminou: ${jobTitle}`,
      failed ? 'error' : 'success',
      {
        label: 'Abrir',
        onClick: () => void router.navigate(`/applications/${encodeURIComponent(id)}`)
      }
    );
  }

  /**
   * A new chat moves to its application's address once it exists. When the first
   * turn was stopped after the application was created, no "done" event arrived:
   * fetch it so the page and the URL still point at it.
   */
  async function adoptCreatedApplication() {
    const id = loadedId;
    if (applicationId || !id) return;
    if (!application) {
      try {
        const [detail, thread] = await Promise.all([api.getApplication(id), api.getChat(id)]);
        if (loadedId !== id) return;
        application = detail;
        messages = thread.messages;
        checkpoints = thread.checkpoints;
        void appState.loadApplications(true).catch(() => {});
      } catch {
        return;
      }
    }
    void router.navigate(`/applications/${encodeURIComponent(id)}`, true);
  }

  async function send(mode: TextMode, text: string) {
    if (busy || blockedReason) return;
    drafts[mode] = '';
    openIntent = null;
    selectedItem = null;
    if (mode === 'job') {
      pendingText = text;
      await scrollToBottom();
      await runTurn({ text: isJobUrl(text) ? text.trim() : text, ...model });
      await tick();
      if (document.activeElement !== document.body) return;
      if (loadedId) actionBar?.focusAction();
      else composer?.focus();
      return;
    }
    await scrollToBottom();
    const started = await runTurn({ text, intent: mode, ...model });
    // Nothing was stored: give the text back instead of losing it.
    if (!started && !drafts[mode]) {
      drafts[mode] = text;
      openIntent = mode;
      return;
    }
    await refocus(mode);
  }

  /** The used control is gone; the keyboard goes back to the action it belongs to. */
  async function refocus(id: ChatActionId) {
    await tick();
    if (document.activeElement === document.body) actionBar?.focusAction(id);
  }

  async function openText(intent: ChatIntent) {
    openIntent = intent;
    await tick();
    composer?.focus();
  }

  async function closeText() {
    const intent = openIntent;
    openIntent = null;
    await tick();
    if (intent) actionBar?.focusAction(intent);
  }

  function runCommand(command: ChatCommand) {
    sheetOpen = false;
    void scrollToBottom();
    return runTurn({ command, ...model });
  }

  async function reanalyze(jobText: string) {
    sheetOpen = false;
    void scrollToBottom();
    await runTurn({ command: 'reanalyze', jobText, ...model });
  }

  async function runAction(id: ChatActionId) {
    switch (id) {
      case 'edit':
      case 'question':
        return openText(id);
      case 'one_page':
        await runTurn({ text: ONE_PAGE_INSTRUCTION, intent: 'edit', ...model });
        break;
      case 'generate':
        await generate();
        break;
      case 'download':
        return download();
      case 'mark_sent':
        await trackApplication('submitted');
        break;
      case 'write_draft':
        await runCommand('proceed');
        break;
      case 'continue':
        await runCommand('continue');
    }
    await refocus(id);
  }

  function stop() {
    if (!controller || !runningTurnId) return;
    stopping = api
      .stopTurn(runningTurnId)
      .catch(() => toast.error('Não consegui avisar o servidor. A IA pode continuar trabalhando.'));
    controller.abort();
    announcement = 'Resposta interrompida.';
    void tick().then(async () => {
      await tick();
      if (document.activeElement === document.body) actionBar?.focusAction();
    });
  }

  /** Phones keep the résumé closed: its button says there is something new to see. */
  function noteResumeChange() {
    if (!isDesktop && !(sheetOpen && sideTab === 'resume')) panelNews = true;
  }

  /** Opens a side panel tab; phones get it as the bottom sheet. */
  function openPanel(tab: SideTab) {
    sideTab = tab;
    if (!isDesktop) sheetOpen = true;
  }

  function showChanges(itemIds: string[]) {
    selectedItem = null;
    revealItemIds = itemIds;
    openPanel('resume');
  }

  function changesRevealed(found: boolean) {
    revealItemIds = null;
    if (!found) toast.push('Estas alterações não aparecem no currículo atual.', 'info');
  }

  function download() {
    if (!application) return;
    const link = document.createElement('a');
    link.href = application.hasPdf
      ? api.getPdfDownloadUrl(application.id)
      : api.getDocxDownloadUrl(application.id);
    link.download = '';
    link.click();
  }

  /** Exports at once when nothing deserves a look first. */
  async function generate() {
    if (!loadedId || !application || !profile || busy) return;
    const upToDate = (application.hasDocx || application.hasPdf) && !documentsStale(application);
    const items = exportCheck(application, profile, defaultSectionOrder);
    if (upToDate || items.some(({ level }) => level === 'attention')) {
      exportCheckOpen = true;
      return;
    }
    await runTurn({ command: 'generate', ...model });
  }

  async function restoreFromHistory(checkpoint: ChatCheckpoint) {
    if (!loadedId || busy) return;
    const id = loadedId;
    const confirmed = await confirmDialog.ask({
      title: 'Restaurar esta versão?',
      message: `O currículo volta para “${checkpoint.label}”. A versão atual continua no histórico, então dá para voltar a ela depois.`,
      confirmLabel: 'Restaurar',
      variant: 'primary'
    });
    if (confirmed && loadedId === id) await restore(checkpoint.id);
  }

  async function closeEditor() {
    if (editDirty) {
      const confirmed = await confirmDialog.ask({
        title: 'Descartar a edição?',
        message: 'O texto que você alterou não foi salvo.',
        confirmLabel: 'Descartar',
        cancelLabel: 'Continuar editando',
        variant: 'warning'
      });
      if (!confirmed) return;
    }
    editing = null;
  }

  function retry() {
    if (localError && !loadedId) {
      const text = drafts.job.trim();
      localError = null;
      if (text) void send('job', text);
      return;
    }
    void runTurn({ retry: true, ...model });
  }

  /** Runs a short request that changes the plan, one at a time and only for this page. */
  async function mutate(
    run: (id: string) => Promise<ChatMutationResult>,
    failure: string
  ): Promise<boolean> {
    const id = loadedId;
    if (!id) return false;
    if (busy) {
      // A second click on the same button needs no message.
      if (running) toast.push('Aguarde a IA terminar para mudar o currículo.', 'info');
      return false;
    }
    const token = loadSeq;
    mutating = true;
    revision++;
    try {
      const result = await run(id);
      if (token !== loadSeq) return false;
      application = result.application;
      checkpoints = result.checkpoints;
      for (const message of result.messages) {
        messages = upsertMessage(messages, message);
        announce(message);
      }
      if (result.messages.length) noteResumeChange();
      selectedItem = null;
      void followMessages();
      return true;
    } catch (err) {
      if (token === loadSeq) toast.error(err instanceof Error ? err.message : failure);
      return false;
    } finally {
      if (token === loadSeq) mutating = false;
    }
  }

  function restore(checkpointId: string) {
    return mutate(
      (id) => api.restoreCheckpoint(id, checkpointId),
      'Não foi possível restaurar a versão.'
    );
  }

  function undo(messageId: string, changeIndexes?: number[]) {
    return mutate(
      (id) => api.undoChanges(id, { messageId, ...(changeIndexes ? { changeIndexes } : {}) }),
      'Não foi possível desfazer.'
    );
  }

  async function changeItems(input: ChatManualItemsInput) {
    const saved = await mutate(
      (id) => api.manualItems(id, input),
      'Não foi possível mudar o currículo.'
    );
    // Points at the passage in its new place.
    if (saved && 'move' in input) revealItemIds = [input.move.itemId];
  }

  async function setFocus(requirementId: string, focus: RequirementFocus) {
    const id = loadedId;
    if (!id || busy) return;
    const token = loadSeq;
    mutating = true;
    revision++;
    try {
      const updated = await api.setRequirementFocus(id, { requirementId, focus });
      if (token !== loadSeq) return;
      application = updated;
      if (updated.tailoringPlan) prioritiesPending = true;
      else toast.success('Prioridade salva. O rascunho vai segui-la.');
    } catch (err) {
      if (token === loadSeq) {
        toast.error(err instanceof Error ? err.message : 'Não foi possível salvar a prioridade.');
      }
    } finally {
      if (token === loadSeq) mutating = false;
    }
  }

  async function applyPriorities() {
    if (!application || busy) return;
    sheetOpen = false;
    void scrollToBottom();
    const started = await runTurn({
      text: prioritiesInstruction(application),
      intent: 'edit',
      ...model
    });
    if (started) prioritiesPending = false;
  }

  async function declareEvidence(requirementId: string, answer: string) {
    sheetOpen = false;
    void scrollToBottom();
    await runTurn({ command: 'add_evidence', evidence: { requirementId, answer }, ...model });
  }

  function draftPassage(item: PreviewItem, intent: ChatIntent, text: string) {
    passageDrafts[item.itemId] = {
      ...(passageDrafts[item.itemId] ?? EMPTY_PASSAGE),
      [intent]: text
    };
  }

  async function askAboutPassage(item: PreviewItem, intent: ChatIntent, text: string) {
    if (busy || blockedReason) return;
    draftPassage(item, intent, '');
    selectedItem = null;
    sheetOpen = false;
    await scrollToBottom();
    const { itemId, label, text: current } = item;
    const started = await runTurn({
      text,
      intent,
      references: [{ itemId, label, text: current }],
      ...model
    });
    // Nothing was stored: the text waits on the passage.
    if (!started) draftPassage(item, intent, text);
    await refocus(intent);
  }

  async function saveEdit() {
    if (!editing?.text.trim()) return;
    const { item, text } = editing;
    const saved = await mutate(
      (id) => api.manualEdit(id, { itemId: item.itemId, text: text.trim() }),
      'Não foi possível salvar a edição.'
    );
    if (saved) editing = null;
  }

  async function trackApplication(status: ApplicationTrackingStatus) {
    const target = application;
    if (!target) return;
    try {
      const tracking = await api.updateApplicationTracking(target.id, status);
      if (application?.id === target.id) application = { ...application, tracking };
      appState.setApplicationTracking(target.id, tracking);
      toast.success('Acompanhamento atualizado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao atualizar acompanhamento');
    }
  }

  onMount(() => {
    // Turns go on without the page and typed messages are kept; only an open text edit is lost.
    const unregisterGuard = registerUnsavedGuard({
      isDirty: () => editDirty,
      confirm: () => ({
        title: 'Sair sem salvar?',
        message: 'A edição do texto ainda não foi salva e será perdida.',
        confirmLabel: 'Sair mesmo assim',
        variant: 'warning'
      })
    });
    const onVisibilityChange = () => {
      if (!document.hidden) unseen = null;
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let cleanupMedia = () => {};
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
      isDesktop = mq.matches;
      const onMediaChange = (event: MediaQueryListEvent) => {
        isDesktop = event.matches;
        if (event.matches) sheetOpen = false;
      };
      mq.addEventListener('change', onMediaChange);
      cleanupMedia = () => mq.removeEventListener('change', onMediaChange);
    }

    return () => {
      // Created by a first turn that is still running: the list does not have it yet.
      if (!applicationId && loadedId && !application) {
        void appState.loadApplications(true).catch(() => {});
      }
      // Nothing still pending may act for a closed page, least of all navigate.
      detachTurn();
      loadSeq++;
      loadedId = null;
      setOnScreen(null);
      resetTitle();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unregisterGuard();
      cleanupMedia();
    };
  });
</script>

{#snippet sidePanel(inSheet: boolean)}
  {#if profile}
    <ChatSidePanel
      {application}
      {profile}
      {checkpoints}
      changedItemIds={changedIds}
      {selectedItem}
      {revealItemIds}
      onRevealed={changesRevealed}
      tab={sideTab}
      running={busy}
      {defaultSectionOrder}
      {inSheet}
      class={inSheet ? 'h-full' : undefined}
      onTabChange={(next) => {
        sideTab = next;
        revealItemIds = null;
      }}
      onSelectItem={(item) => (selectedItem = item)}
      {blockedReason}
      passageDrafts={(selectedItem && passageDrafts[selectedItem.itemId]) || EMPTY_PASSAGE}
      onPassageDraft={draftPassage}
      onAsk={(item, intent, text) => void askAboutPassage(item, intent, text)}
      onCommand={(command) => void runCommand(command)}
      onEdit={(item) => {
        selectedItem = null;
        sheetOpen = false;
        editing = { item, text: item.text };
      }}
      onReanalyze={(jobText) => void reanalyze(jobText)}
      onRestore={(checkpoint) => void restoreFromHistory(checkpoint)}
      onItems={(input) => void changeItems(input)}
      onGenerate={() => {
        sheetOpen = false;
        void generate();
      }}
      onFocus={(requirementId, focus) => void setFocus(requirementId, focus)}
      {prioritiesPending}
      onApplyPriorities={() => void applyPriorities()}
      onDeclare={(requirementId, answer) => void declareEvidence(requirementId, answer)}
    />
  {/if}
{/snippet}

<div
  data-chat-layout={isDesktop ? 'split' : 'single'}
  class={[
    'h-dvh w-full',
    isDesktop ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,42%)]' : 'flex flex-col'
  ]}
>
  <section class="bg-card flex h-dvh min-h-0 min-w-0 flex-col" aria-label="Chat da candidatura">
    <header class="flex h-14 shrink-0 items-center gap-2 px-3 sm:px-4">
      <Button
        variant="ghost"
        size="icon-sm"
        class="text-muted-foreground shrink-0 rounded-lg"
        onclick={() => router.navigate('/applications')}
        aria-label="Voltar para Candidaturas"
        title="Voltar para Candidaturas"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
      </Button>
      {#if loading && applicationId}
        <Skeleton class="h-5 w-1/2 rounded-md" />
      {:else}
        <div class="flex min-w-0 flex-1 items-baseline gap-2">
          <h1
            class="text-foreground min-w-0 truncate text-[15px] font-semibold"
            title={application?.jobTitle}
          >
            {application ? application.jobTitle : 'Nova candidatura'}
          </h1>
          {#if application}
            <p
              class="text-muted-foreground hidden min-w-0 shrink-[2] truncate text-[13px] sm:block"
            >
              {[application.companyName, application.jobAnalysis?.seniority]
                .filter(Boolean)
                .join(' · ')}
            </p>
          {/if}
        </div>
        {#if application?.jobUrl}
          <Button
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground shrink-0 rounded-lg"
            href={application.jobUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Abrir a vaga original"
            title="Abrir a vaga original"
          >
            <ExternalLink class="size-4" aria-hidden="true" />
          </Button>
        {/if}
        {#if application}
          <div class="flex h-8 shrink-0 items-center px-2">
            <ApplicationStatusMenu
              quiet
              compact
              outdated={documentsStale(application)}
              item={application}
              onTrack={trackApplication}
            />
          </div>
        {/if}
        {#if !isDesktop && profile}
          <Button
            variant="outline"
            size="sm"
            class="relative shrink-0"
            aria-label={panelNews ? 'Ver currículo, que mudou' : 'Ver currículo'}
            onclick={() => (sheetOpen = true)}
          >
            <FileText class="size-4" aria-hidden="true" /> Currículo
            {#if panelNews}
              <span
                class="bg-primary ring-card absolute -top-1 -right-1 size-2.5 rounded-full ring-2"
                aria-hidden="true"
              ></span>
            {/if}
          </Button>
        {/if}
      {/if}
    </header>

    {#if loadError}
      <div class="p-4 sm:p-6">
        <ErrorAlert
          title="Não foi possível carregar a candidatura."
          message={loadError}
          onRetry={() => load(applicationId)}
        />
      </div>
    {:else}
      {#if isEmpty}
        <!-- Pushes the greeting towards the middle; gives way first on short screens. -->
        <div class="min-h-0 shrink-[99] basis-[22dvh]" aria-hidden="true"></div>
      {/if}
      <div class={['relative flex min-h-0 flex-col', isEmpty ? 'shrink' : 'flex-1']}>
        <ScrollArea class="min-h-0 flex-1" bind:viewportRef={scrollViewport}>
          <!-- `relative` keeps the sr-only labels inside the scroll area; without it they stretch the page. -->
          <div class="relative mx-auto max-w-3xl px-4 pt-4 pb-10 sm:px-6">
            {#if loading}
              <div class="space-y-4" role="status">
                <span class="sr-only">Carregando conversa</span>
                <Skeleton class="ml-auto h-10 w-2/3 rounded-2xl" />
                <Skeleton class="h-24 w-full rounded-xl" />
              </div>
            {:else if isEmpty}
              <div class="space-y-2 text-center">
                <h2
                  class="font-display text-foreground text-2xl font-semibold tracking-tight sm:text-3xl"
                >
                  {firstName ? `Olá, ${firstName}. Qual é a vaga?` : 'Qual é a vaga?'}
                </h2>
                <p class="text-muted-foreground mx-auto max-w-md text-[15px]">
                  Cole o link ou o texto. A IA compara com o seu Perfil mestre e escreve o rascunho
                  do currículo.
                </p>
              </div>
            {:else if application && !messages.length && !running}
              <p class="text-muted-foreground text-sm">
                Esta vaga foi salva, mas ainda não foi comparada com o seu Perfil mestre.
              </p>
            {/if}

            {#each messages as message, index (message.id)}
              {@const redo = message.id === lastMessageId ? redoTarget(message, checkpoints) : null}
              {@const time = timeDivider(messages[index - 1], message)}
              {#if time}
                <p class={['text-muted-foreground text-center text-xs', index > 0 && 'mt-8']}>
                  <time datetime={message.createdAt}>{time}</time>
                </p>
              {/if}
              <!-- Messages of the same reply sit closer together than a change of turn. -->
              <div
                class={index === 0
                  ? 'mt-4'
                  : message.role === 'assistant' && messages[index - 1]?.role === 'assistant'
                    ? 'mt-5'
                    : 'mt-8'}
              >
                <ChatMessageItem
                  {message}
                  {application}
                  {profile}
                  {busy}
                  undone={undone.get(message.id) ?? NONE_UNDONE}
                  replyText={running && message.id === lastMessageId
                    ? null
                    : (replies.get(message.id) ?? null)}
                  isLast={message.id === lastMessageId}
                  questionsOpen={message.id === openQuestionsId}
                  answerDrafts={answerDrafts[message.id] ?? {}}
                  isLatestDocuments={message.id === latestDocumentsId}
                  onUndo={(changeIndexes) => void undo(message.id, changeIndexes)}
                  onRedo={redo ? () => void restore(redo) : undefined}
                  onRetry={retry}
                  onAnswerDraft={(questionId, text) =>
                    (answerDrafts[message.id] = {
                      ...answerDrafts[message.id],
                      [questionId]: text
                    })}
                  onSubmitAnswers={(answers) =>
                    void runTurn({ command: 'proceed', answers, ...model })}
                  onApplyEdit={({ instruction, references }) =>
                    void runTurn({ text: instruction, intent: 'edit', references, ...model })}
                  isApplied={(instruction) => suggestionApplied(messages, message.id, instruction)}
                  onOpenPanel={openPanel}
                  onShowChanges={showChanges}
                  onGenerate={() => void generate()}
                  onProfileAdded={(updated, updatedProfile) => {
                    application = updated;
                    appState.setProfile(updatedProfile);
                  }}
                />
              </div>
            {/each}

            {#if pendingText}
              <div class="flex justify-end">
                <div
                  class="bg-muted text-foreground max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-6 sm:max-w-[75%]"
                >
                  <p
                    class={[
                      'wrap-break-word whitespace-pre-wrap',
                      isLongText(pendingText) && 'line-clamp-6'
                    ]}
                  >
                    {pendingText}
                  </p>
                </div>
              </div>
            {/if}

            {#if localError}
              <div
                role="alert"
                class="border-border mt-8 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm"
              >
                <p class="text-foreground min-w-0 flex-1">{localError.message}</p>
                <Button size="sm" variant="outline" onclick={retry}>Tentar de novo</Button>
              </div>
            {/if}

            {#if running && progress}
              <ChatProgress
                text={progress.text}
                step={pipelineStep(progress.stage, phase)}
                startedAt={progress.startedAt}
                expected={progress.expected}
              />
            {/if}
          </div>
        </ScrollArea>
        <p class="sr-only" aria-live="polite">{announcement}</p>
        {#if !isEmpty}
          <!-- Messages fade out under the message box instead of meeting a hard line. -->
          <div
            class="from-card pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-linear-to-t to-transparent"
            aria-hidden="true"
          ></div>
        {/if}
        {#if awayFromBottom && !loading}
          <Button
            variant="outline"
            size="icon"
            class="bg-card dark:bg-muted absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full shadow-md"
            aria-label="Ir para o fim"
            title="Ir para o fim"
            onclick={() => void scrollToBottom()}
          >
            <ArrowDown class="size-4" aria-hidden="true" />
          </Button>
        {/if}
      </div>

      <div class="shrink-0 px-3 pb-3 sm:px-6">
        <div class="mx-auto max-w-3xl">
          {#if textMode && !running}
            {#key textMode}
              <ChatComposer
                bind:this={composer}
                bind:value={drafts[textMode]}
                title={TEXT_MODES[textMode].title}
                placeholder={TEXT_MODES[textMode].placeholder}
                {blockedReason}
                onSend={(text) => void send(textMode, text)}
                onClose={textMode === 'job' ? undefined : () => void closeText()}
              />
            {/key}
          {:else if !loading}
            <ChatActionBar
              bind:this={actionBar}
              {actions}
              {running}
              {blockedReason}
              onAction={(id) => void runAction(id)}
              onStop={stop}
            />
          {/if}
          <div class="mt-1.5 flex flex-wrap items-center justify-between gap-x-3">
            <p
              class={['text-xs', blockedReason ? 'text-foreground' : 'text-muted-foreground']}
              role={blockedReason ? 'status' : undefined}
            >
              {blockedReason ?? 'A IA pode errar. Confira o currículo antes de enviar.'}
            </p>
            {#if application?.appliedInstructionSkills?.length}
              {@const skills = application.appliedInstructionSkills
                .map(({ name }) => name)
                .join(', ')}
              <p
                class="text-muted-foreground max-w-60 min-w-0 truncate text-xs"
                title={`Skills de escrita usadas neste currículo: ${skills}`}
              >
                Skills: {skills}
              </p>
            {/if}
            <ModelSelector
              value={model}
              onchange={(next) => (model = next)}
              disabled={running}
              ariaLabel="Modelo e raciocínio da IA"
              class="text-muted-foreground hover:text-foreground -mr-2 ml-auto h-8 min-w-0 border-0 bg-transparent px-2 text-xs font-normal shadow-none dark:bg-transparent"
            />
          </div>
        </div>
      </div>
    {/if}
  </section>

  {#if isDesktop}
    <aside class="sticky top-0 h-dvh min-w-0 overflow-hidden" aria-label="Painel da candidatura">
      {#if loading}
        <div
          class="border-border bg-card flex h-dvh flex-col gap-4 border-l p-5"
          aria-hidden="true"
        >
          <Skeleton class="h-8 w-full rounded-md" />
          <Skeleton class="min-h-0 flex-1 rounded-lg" />
        </div>
      {:else}
        {@render sidePanel(false)}
      {/if}
    </aside>
  {/if}
</div>

{#if !isDesktop}
  <Sheet.Root
    bind:open={sheetOpen}
    onOpenChange={(open) => {
      // A jump the closed panel never made must not happen the next time it opens.
      if (!open) revealItemIds = null;
    }}
  >
    <Sheet.Content
      side="bottom"
      class="gap-0 overflow-hidden rounded-t-2xl p-0 data-[side=bottom]:h-[88dvh] data-[side=bottom]:max-h-[88dvh]"
      aria-label="Painel da candidatura"
    >
      <Sheet.Title class="sr-only">Currículo, vaga e histórico</Sheet.Title>
      <Sheet.Description class="sr-only">
        Prévia do currículo, análise da vaga e versões desta candidatura.
      </Sheet.Description>
      {@render sidePanel(true)}
    </Sheet.Content>
  </Sheet.Root>
{/if}

<Dialog.Root
  bind:open={
    () => Boolean(editing),
    (open) => {
      if (!open) void closeEditor();
    }
  }
>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>Editar texto</Dialog.Title>
      <Dialog.Description>
        {editing?.item.label}. A edição vira uma nova versão no histórico.
      </Dialog.Description>
    </Dialog.Header>
    {#if editing}
      <Textarea bind:value={editing.text} rows={5} autosize aria-label="Texto do currículo" />
    {/if}
    <Dialog.Footer>
      <Button variant="outline" onclick={() => void closeEditor()}>Cancelar</Button>
      <Button disabled={!editing?.text.trim() || busy} onclick={saveEdit}>Salvar</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

{#if application && profile}
  <ExportCheckDialog
    bind:open={exportCheckOpen}
    {application}
    {profile}
    {defaultSectionOrder}
    onConfirm={() => {
      exportCheckOpen = false;
      void runTurn({ command: 'generate', ...model });
    }}
    onShowJob={() => {
      exportCheckOpen = false;
      openPanel('job');
    }}
  />
{/if}
