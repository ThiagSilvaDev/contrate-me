import { tick } from 'svelte';
import {
  DEFAULT_MODEL_CHOICE,
  DEFAULT_RESUME_SECTION_ORDER,
  PROVIDER_LABELS,
  undoneChanges,
  type ApplicationDetail,
  type ApplicationSource,
  type ApplicationUsageSummary,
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
} from '@vitfolio/shared';
import { api } from '$lib/api/index.js';
import type { ChatTurnPayload } from '$lib/api/chat.js';
import { ApiError } from '$lib/api/http.js';
import { appState } from '$lib/app-state.svelte.js';
import { confirmDialog } from '$lib/confirm.svelte.js';
import { applicationPath } from '$lib/paths.js';
import { evaluateProfileReadiness } from '$lib/readiness.js';
import { router } from '$lib/router.svelte.js';
import { session } from '$lib/session.svelte.js';
import { toast } from '$lib/toast.svelte.js';
import { registerUnsavedGuard } from '$lib/unsaved-guard.svelte.js';
import { TrackingController } from '../../applications/tracking/tracking.svelte.js';
import type { SideTab } from '../panel/ChatSidePanel.svelte';
import type { PreviewItem } from '../panel/preview-marks.js';
import {
  rememberRunningStart,
  runningStart,
  takePendingChatAction,
  takePendingChatStart
} from './chat-launch.js';
import {
  chatActions,
  chatNote,
  chatPhase,
  changedItemIdsOf,
  documentsStale,
  INTERVIEW_QUESTION,
  latestChangesCard,
  latestDocumentsMessageId,
  ONE_PAGE_INSTRUCTION,
  openQuestionsMessageId,
  prioritiesInstruction,
  replyTexts,
  STAGE_FALLBACK,
  upsertMessage,
  type ChatActionId,
  type TextMode
} from './chat-model.js';
import { loadDrafts, saveDrafts } from './draft-store.js';
import { exportCheck, resumePages } from '../dialogs/export-check.js';
import { expectedSeconds, rememberStage } from './stage-timing.js';
import {
  chatTitle,
  isOnScreen,
  notifyTurnEnded,
  setOnScreen,
  type TurnOutcome
} from './turn-alerts.js';

export const EMPTY_PASSAGE: Record<ChatIntent, string> = { edit: '', question: '' };
// An empty constant shared by every message without undone changes; it never changes.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
export const NONE_UNDONE: ReadonlySet<number> = new Set();
/** Waits between tries to follow a turn again after the connection dropped. */
export const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000, 15_000];
const DESKTOP_MEDIA_QUERY = '(min-width: 1280px)';

function matchesDesktop(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

/** What was typed for each purpose; closing a field keeps its text. */
type TextDrafts = Record<TextMode, string>;
const emptyDrafts = (): TextDrafts => ({ job: '', edit: '', question: '' });

/** What the running turn is doing, and since when. */
export interface TurnProgress {
  stage: ChatStage;
  text: string;
  startedAt: number;
  expected: number | null;
  /** The server reported this stage; until then it is only a placeholder. */
  reported: boolean;
}

/** What the session needs from the page that shows it: scrolling and keyboard focus. */
export interface ChatSessionView {
  /** Scrolls to the latest message and keeps following new ones. */
  scrollToBottom(): Promise<void>;
  /** Keeps the end in view, unless the reader went back to read something. */
  followMessages(): Promise<void>;
  focusComposer(): void;
  /** Focuses an action of the action bar, or its first one. */
  focusAction(id?: ChatActionId): void;
}

export interface ChatSessionOptions {
  /** The application the route points at; null for a new chat. */
  routeId: () => string | null;
  view: ChatSessionView;
}

/**
 * The state and actions of the application chat page: loading the thread, running,
 * following and reconnecting turns, plan mutations, drafts and export. The page only
 * lays it out and forwards events.
 */
export class ChatSession {
  readonly #routeId: () => string | null;
  readonly #view: ChatSessionView;

  // The application this page shows; a new chat adopts the one its first message creates.
  loadedId = $state<string | null>(null);
  application = $state<ApplicationDetail | null>(null);
  usage = $state<ApplicationUsageSummary | null>(null);
  messages = $state<ChatMessage[]>([]);
  checkpoints = $state<ChatCheckpoint[]>([]);
  loading = $state(true);
  loadError = $state('');

  model = $state<ModelChoice>(DEFAULT_MODEL_CHOICE);
  drafts = $state<TextDrafts>(emptyDrafts());
  /** Where the job of a new chat was found, sent with its text. */
  jobSource = $state<ApplicationSource | null>(null);
  /** What was typed about a résumé passage, by item. */
  passageDrafts = $state<Record<string, Record<ChatIntent, string>>>({});
  /** The text field open over the actions, if any. */
  openIntent = $state<ChatIntent | null>(null);
  /** Answers being typed, by message and question: ids repeat in a new round. */
  answerDrafts = $state<Record<string, Record<string, string>>>({});
  running = $state(false);
  /** Undoing, restoring or saving an edit: short requests that also change the plan. */
  mutating = $state(false);
  progress = $state.raw<TurnProgress | null>(null);
  /** The first message of a new chat, shown until the server stores it. */
  pendingText = $state<string | null>(null);
  /** A failure before anything was stored (new chats only). */
  localError = $state<{ message: string; code?: string; payload: ChatTurnPayload } | null>(null);
  /** How a turn ended while the tab was out of sight. */
  unseen = $state<TurnOutcome | null>(null);
  /** The résumé changed while phones had it closed. */
  panelNews = $state(false);
  /** Requirement priorities changed after the draft, which does not follow them yet. */
  prioritiesPending = $state(false);

  selectedItem = $state<PreviewItem | null>(null);
  /** Changed items the preview still has to scroll to and flash. */
  revealItemIds = $state.raw<string[] | null>(null);
  sideTab = $state<SideTab>('resume');
  sheetOpen = $state(false);
  isDesktop = $state(matchesDesktop());
  editing = $state<{ item: PreviewItem; text: string } | null>(null);
  /** Read out by screen readers when a message arrives; the thread itself is not live. */
  announcement = $state('');
  exportCheckOpen = $state(false);
  /** The files were downloaded in this visit, so the next step is to send them. */
  downloaded = $state(false);

  /** What happens after the résumé is sent. */
  readonly tracking = new TrackingController((id, tracking) => {
    if (this.application?.id === id) this.application = { ...this.application, tracking };
  });

  #turn: AbortController | null = null;
  #runningTurnId: string | null = null;
  /** The stop on its way to the server. */
  #stopping: Promise<unknown> | null = null;
  /** Events read again tell nothing about how long a stage takes. */
  #timingStages = true;
  // Each load gets a token: a load superseded by another one touches nothing.
  #loadSeq = 0;
  /** Counts turns and plan changes: an older read of the thread must not replace their result. */
  #revision = 0;

  readonly busy = $derived(this.running || this.mutating);
  readonly profile = $derived<FullProfile | null>(appState.profile);
  readonly readiness = $derived(evaluateProfileReadiness(this.profile));
  readonly missingKeys = $derived(
    appState.missingKeys(this.model.model).map((provider) => PROVIDER_LABELS[provider])
  );
  readonly blockedReason = $derived(
    this.missingKeys.length
      ? session.isAdmin
        ? `Falta a chave da API (${this.missingKeys.join(' e ')}) no servidor. Defina a chave no ambiente ou escolha outro modelo.`
        : `Falta a chave da API (${this.missingKeys.join(' e ')}). Escolha outro modelo ou fale com quem administra o app.`
      : !this.readiness.isReadyForApplications
        ? 'Complete seu Perfil mestre para usar a IA.'
        : null
  );
  readonly phase = $derived(chatPhase(this.application));
  readonly lastChanges = $derived(latestChangesCard(this.messages));
  readonly undone = $derived(undoneChanges(this.messages));
  readonly changedIds = $derived(changedItemIdsOf(this.lastChanges));
  readonly openQuestionsId = $derived(openQuestionsMessageId(this.messages, this.application));
  readonly pages = $derived(
    this.application && this.profile ? resumePages(this.application, this.profile) : null
  );
  readonly interviewPrepared = $derived(
    this.messages.some(({ role, text }) => role === 'user' && text === INTERVIEW_QUESTION)
  );
  readonly actions = $derived(
    chatActions(this.application, {
      questionsOpen: Boolean(this.openQuestionsId),
      pages: this.pages,
      downloaded: this.downloaded,
      interviewPrepared: this.interviewPrepared
    })
  );
  readonly note = $derived(chatNote(this.application, this.downloaded));
  readonly textMode = $derived<TextMode | null>(
    // An application still loading is not a new one.
    this.phase === 'new' ? (this.loading || this.loadedId ? null : 'job') : this.openIntent
  );
  readonly defaultSectionOrder = $derived(
    appState.settings?.defaultSectionOrder ?? DEFAULT_RESUME_SECTION_ORDER
  );
  readonly lastMessageId = $derived(this.messages.at(-1)?.id ?? null);
  readonly replies = $derived(replyTexts(this.messages));
  /** Nothing sent yet: the greeting and the message box sit in the middle of the page. */
  readonly isEmpty = $derived(
    !this.loading &&
      !this.loadedId &&
      !this.messages.length &&
      !this.pendingText &&
      !this.localError &&
      !this.running
  );
  /** A new chat with nothing to adapt to the job yet: it asks for the profile instead of the job. */
  readonly needsProfile = $derived(this.isEmpty && !this.readiness.isReadyForApplications);
  readonly firstName = $derived(
    this.readiness.isReadyForApplications
      ? (this.profile?.basics.fullName.trim().split(/\s+/)[0] ?? '')
      : ''
  );
  readonly latestDocumentsId = $derived(latestDocumentsMessageId(this.messages));
  readonly editDirty = $derived(
    Boolean(this.editing && this.editing.text.trim() !== this.editing.item.text.trim())
  );
  /** The browser tab's title: says when the AI is working or finished out of sight. */
  readonly title = $derived(
    chatTitle(this.application?.jobTitle ?? null, this.running, this.unseen)
  );

  constructor({ routeId, view }: ChatSessionOptions) {
    this.#routeId = routeId;
    this.#view = view;
  }

  /**
   * Wires the session to the browser while the page is open: navigation protection,
   * tab visibility and the desktop breakpoint. The returned cleanup lets a running
   * turn go on at the server and keeps anything pending from acting for a closed page.
   */
  connect(): () => void {
    // Turns go on without the page and typed messages are kept; only an open text edit is lost.
    const unregisterGuard = registerUnsavedGuard({
      isDirty: () => this.editDirty,
      confirm: () => ({
        title: 'Sair sem salvar?',
        message: 'A edição do texto ainda não foi salva e será perdida.',
        confirmLabel: 'Sair mesmo assim',
        variant: 'warning'
      })
    });
    const onVisibilityChange = () => {
      if (!document.hidden) this.unseen = null;
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let cleanupMedia = () => {};
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
      this.isDesktop = mq.matches;
      const onMediaChange = (event: MediaQueryListEvent) => {
        this.isDesktop = event.matches;
        if (event.matches) this.sheetOpen = false;
      };
      mq.addEventListener('change', onMediaChange);
      cleanupMedia = () => mq.removeEventListener('change', onMediaChange);
    }

    return () => {
      // Created by a first turn that is still running: the list does not have it yet.
      if (!this.#routeId() && this.loadedId && !this.application) {
        void appState.loadApplications(true).catch(() => {});
      }
      // Nothing still pending may act for a closed page, least of all navigate.
      this.#detachTurn();
      this.#loadSeq++;
      this.loadedId = null;
      setOnScreen(null);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unregisterGuard();
      cleanupMedia();
    };
  }

  /**
   * Shows the application the route points at. A new chat that created its
   * application already shows it, so adopting its id does not reload.
   */
  open(id: string | null) {
    if (id !== this.loadedId || this.loading) void this.load(id);
  }

  /** What is typed survives a reload: it stays in this browser until it is sent. */
  persistDrafts() {
    const typed = $state.snapshot({
      texts: this.drafts,
      answers: this.answerDrafts,
      passages: this.passageDrafts,
      // It belongs to the job text: alone, it would be proposed for the next job.
      source: this.loadedId === null && this.drafts.job.trim() ? this.jobSource : null
    });
    if (!this.loading && !this.loadError) saveDrafts(this.loadedId, typed);
  }

  /** The sheet shows what was new. */
  seePanelNews() {
    if (this.sheetOpen && this.sideTab === 'resume') this.panelNews = false;
  }

  /** A turn left running goes on at the server, and reports its end wherever the user is. */
  #detachTurn() {
    this.#turn = null;
    this.#runningTurnId = null;
    rememberRunningStart(null);
  }

  #resetState() {
    this.#detachTurn();
    this.application = null;
    this.usage = null;
    this.messages = [];
    this.checkpoints = [];
    this.drafts = emptyDrafts();
    this.jobSource = null;
    this.openIntent = null;
    this.answerDrafts = {};
    this.passageDrafts = {};
    this.running = false;
    this.mutating = false;
    this.progress = null;
    this.pendingText = null;
    this.localError = null;
    this.selectedItem = null;
    this.revealItemIds = null;
    this.sideTab = 'resume';
    this.sheetOpen = false;
    this.editing = null;
    this.exportCheckOpen = false;
    this.downloaded = false;
    this.tracking.open = false;
    this.announcement = '';
    this.unseen = null;
    this.panelNews = false;
    this.prioritiesPending = false;
  }

  async load(id: string | null) {
    const token = ++this.#loadSeq;
    // Only a reload leaves one behind; moving between pages forgets it.
    const start = id ? null : runningStart();
    const chosen = id ? takePendingChatAction(id) : null;
    this.#resetState();
    this.loadedId = id;
    this.loading = true;
    this.loadError = '';
    let failed = '';
    let activeTurnId: string | undefined;
    try {
      const [, settings] = await Promise.all([appState.loadProfile(), appState.loadSettings()]);
      const [detail, thread] = id
        ? await Promise.all([api.getApplication(id), api.getChat(id)])
        : [null, null];
      if (token !== this.#loadSeq) return;
      this.model = {
        model: detail?.modelUsed ?? settings.defaultModel,
        reasoning: detail?.reasoningUsed ?? settings.defaultReasoning
      };
      if (detail && thread) {
        this.application = detail;
        this.messages = thread.messages;
        this.checkpoints = thread.checkpoints;
        activeTurnId = thread.activeTurnId;
        void this.#loadUsage(detail.id);
      }
      const typed = loadDrafts(id);
      if (typed) {
        this.drafts = { ...emptyDrafts(), ...typed.texts };
        this.answerDrafts = typed.answers;
        this.passageDrafts = typed.passages;
        this.jobSource = typed.source ?? null;
      }
    } catch (err) {
      failed = err instanceof Error ? err.message : 'Erro ao carregar a candidatura.';
    }
    if (token !== this.#loadSeq) return;
    this.loadError = failed;
    this.loading = false;
    if (this.loadError) return;
    await this.#view.scrollToBottom();
    if (token !== this.#loadSeq) return;
    if (activeTurnId) {
      void this.followTurn(activeTurnId);
    } else if (!id) {
      const pending = takePendingChatStart();
      if (pending) this.jobSource = pending.source;
      if (start?.applicationId && !pending) {
        void router.navigate(applicationPath(start.applicationId), true);
      } else if (start && !pending) {
        this.pendingText = start.text;
        this.jobSource = start.source ?? null;
        rememberRunningStart(start);
        void this.followTurn(start.turnId, start.text);
      } else if (pending && !this.blockedReason) {
        void this.send('job', pending.text);
      } else {
        if (pending) this.drafts.job = pending.text;
        await tick();
        this.#view.focusComposer();
      }
    } else if (this.application && !this.messages.length && !this.blockedReason) {
      // Created through the API (or drafted before the chat): run what is missing.
      void this.runTurn({ command: 'continue' });
    } else if (chosen === 'interview' && !this.interviewPrepared && !this.blockedReason) {
      void this.runAction(chosen);
    }
  }

  /** Loads the application of the route again, after a failed load. */
  reload() {
    return this.load(this.#routeId());
  }

  #handleEvent(event: ChatTurnEvent) {
    switch (event.type) {
      case 'status':
        if (event.stage === 'budget_warning') {
          toast.withAction(event.message, 'info', {
            label: 'Ver uso',
            onClick: () => void router.navigate('/settings/usage')
          });
          break;
        }
        this.#setProgress(event.stage, event.message, { at: event.at });
        break;
      case 'message':
        if (event.message.role === 'user') this.pendingText = null;
        else if (!this.messages.some(({ id }) => id === event.message.id)) {
          this.#announce(event.message);
        }
        if (event.message.cards.some(({ kind }) => kind === 'changes')) this.#noteResumeChange();
        this.messages = upsertMessage(this.messages, event.message);
        if (!this.loadedId) {
          this.loadedId = event.message.applicationId;
          const start = runningStart();
          if (start) rememberRunningStart({ ...start, applicationId: this.loadedId });
        }
        void (event.message.role === 'user'
          ? this.#view.scrollToBottom()
          : this.#view.followMessages());
        break;
      case 'done': {
        const summaryChanged =
          this.application?.status !== event.application.status ||
          this.application?.matchScore !== event.application.matchScore;
        this.application = event.application;
        this.checkpoints = event.checkpoints;
        this.#finishStage();
        if (summaryChanged || !this.#routeId()) {
          void appState.loadApplications(true).catch(() => {});
        }
        break;
      }
      case 'error':
        this.localError = {
          message: event.message,
          ...(event.code ? { code: event.code } : {}),
          payload: { text: this.pendingText ?? '' }
        };
        break;
    }
  }

  /** The stage that just ended took this long: the next time says what to expect. */
  #finishStage() {
    if (this.progress?.reported && this.#timingStages) {
      rememberStage(this.progress.stage, this.model, (Date.now() - this.progress.startedAt) / 1000);
    }
  }

  #setProgress(
    stage: ChatStage,
    message = '',
    { reported = true, at }: { reported?: boolean; at?: string } = {}
  ) {
    const text = message || STAGE_FALLBACK[stage];
    const progress = this.progress;
    if (progress?.stage === stage) {
      this.progress = {
        ...progress,
        text,
        reported,
        ...(at && !progress.reported ? { startedAt: Date.parse(at) } : {})
      };
      return;
    }
    this.#finishStage();
    this.progress = {
      stage,
      text,
      startedAt: at ? Date.parse(at) : Date.now(),
      expected: expectedSeconds(stage, this.model),
      reported
    };
  }

  #announce({ text, cards }: ChatMessage) {
    const error = cards.find((card) => card.kind === 'error');
    // Errors are announced by their own alert.
    if (text && !error) this.announcement = text;
  }

  /** Reads the application again when a turn ended without saying how it was left. */
  async #refresh(id: string) {
    const token = this.#loadSeq;
    const seen = this.#revision;
    try {
      const [detail, thread] = await Promise.all([api.getApplication(id), api.getChat(id)]);
      if (token !== this.#loadSeq || this.loadedId !== id || this.#revision !== seen) return;
      this.application = detail;
      this.messages = thread.messages;
      this.checkpoints = thread.checkpoints;
    } catch {
      // What is on screen stays; the next action reports the problem.
    }
  }

  /** Runs a turn; false when the server refused it before anything happened. */
  async runTurn(payload: ChatTurnPayload): Promise<boolean> {
    if (this.busy) return false;
    if (this.blockedReason && payload.command !== 'generate') {
      toast.error(this.blockedReason);
      return false;
    }
    const turnId = crypto.randomUUID();
    const id = this.loadedId;
    const body = { ...payload, turnId };
    if (!id) {
      rememberRunningStart({ turnId, text: payload.text ?? '', source: payload.source ?? null });
    }
    return this.#trackTurn(turnId, payload, (onEvent, signal) =>
      id ? api.sendChat(id, body, onEvent, signal) : api.startChat(body, onEvent, signal)
    );
  }

  /** Goes back to a turn the server kept running while this page was away. */
  followTurn(turnId: string, text = ''): Promise<boolean> {
    return this.#trackTurn(
      turnId,
      { text },
      (onEvent, signal) => api.followTurn(turnId, onEvent, signal),
      { resumed: true }
    );
  }

  #showReconnecting() {
    this.#setProgress(this.progress?.stage ?? 'thinking', 'Reconectando…');
  }

  /** Reads a turn again after the connection dropped; false when the server stays away. */
  async #reconnect(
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

  async #trackTurn(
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
        ? this.messages.filter(({ role }) => role === 'user').at(-1)?.id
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
      if (this.#turn !== turn) reportInBackground(event, failed);
      else this.#handleEvent(event);
    };
    this.running = true;
    this.#revision++;
    this.progress = null;
    this.#timingStages = !resumed;
    if (payload.command !== 'generate' && (this.loadedId || payload.command)) {
      this.#setProgress('thinking', '', { reported: false });
    }
    this.localError = null;
    this.#turn = turn;
    this.#runningTurnId = turnId;
    this.#stopping = null;
    const id = this.loadedId;
    try {
      try {
        await open(onEvent, turn.signal);
      } catch (err) {
        // Only a connection lost halfway is worth another try.
        const dropped = started && err instanceof ApiError && err.status === 0;
        if (turn.signal.aborted || !dropped) throw err;
        this.#timingStages = false;
        if (this.#turn === turn) this.#showReconnecting();
        ended = await this.#reconnect(turnId, onEvent, turn.signal);
      }
      if (!finished && !this.loadedId && this.#turn === turn) {
        // Nothing was stored, so no conversation shows what happened.
        this.localError = { message: 'A análise foi interrompida. Tente de novo.', payload };
      } else if (!finished && !ended && this.#turn === turn) {
        toast.error(
          'A resposta terminou antes da hora. Confira o que ficou salvo e tente de novo.'
        );
      }
    } catch (err) {
      if (turn.signal.aborted) {
        // What the server keeps is read below, so the stop has to reach it first.
        await this.#stopping;
        const last = this.messages.find(({ id: messageId }) => messageId === ownMessageId);
        if (last && this.#turn === turn) {
          this.messages = upsertMessage(this.messages, { ...last, status: 'interrupted' });
        }
      } else if (
        this.#turn !== turn ||
        (resumed && err instanceof ApiError && err.status === 404)
      ) {
        // Nobody is looking, or the turn ended before this page came back.
      } else if (!id && !this.loadedId) {
        this.localError = {
          message: err instanceof Error ? err.message : 'Não foi possível enviar.',
          payload
        };
      } else {
        toast.error(err instanceof Error ? err.message : 'Não foi possível enviar a mensagem.');
      }
    } finally {
      // A turn superseded by a page switch leaves the new page's state alone.
      if (this.#turn === turn) {
        this.#turn = null;
        this.#runningTurnId = null;
        this.running = false;
        this.progress = null;
        if (!id) rememberRunningStart(null);
        if (!this.loadedId) {
          this.pendingText = null;
          // Nothing was stored: the job text goes back to the field, to fix or send again.
          if (!this.drafts.job) this.drafts.job = payload.text ?? '';
        }
        if (finished && document.hidden) {
          this.unseen = failed ? 'failed' : 'done';
          notifyTurnEnded(this.application?.jobTitle ?? 'Nova candidatura', this.unseen);
        }
        // The actions come back and take room from the conversation.
        void this.#view.followMessages();
        if (this.#routeId() && this.loadedId && !finished) {
          await this.#refresh(this.loadedId);
          // The server may still be marking the message a stop left without a reply.
          const own = this.messages.find(({ id: messageId }) => messageId === ownMessageId);
          if (turn.signal.aborted && own && own.id === this.messages.at(-1)?.id) {
            this.messages = upsertMessage(this.messages, { ...own, status: 'interrupted' });
          }
        }
        if (this.loadedId) {
          void this.#loadUsage(this.loadedId);
        }
        void this.#adoptCreatedApplication();
      }
    }
    return started;
  }

  /** Loads per-application spend; failures stay silent so usage never blocks the chat. */
  async #loadUsage(id: string) {
    const token = this.#loadSeq;
    try {
      const summary = await api.getApplicationUsage(id);
      if (token !== this.#loadSeq || this.loadedId !== id) return;
      this.usage = summary;
    } catch {
      // Usage is informational.
    }
  }

  /**
   * A new chat moves to its application's address once it exists. When the first
   * turn was stopped after the application was created, no "done" event arrived:
   * fetch it so the page and the URL still point at it.
   */
  async #adoptCreatedApplication() {
    const id = this.loadedId;
    if (this.#routeId() || !id) return;
    if (!this.application) {
      try {
        const [detail, thread] = await Promise.all([api.getApplication(id), api.getChat(id)]);
        if (this.loadedId !== id) return;
        this.application = detail;
        this.messages = thread.messages;
        this.checkpoints = thread.checkpoints;
        void appState.loadApplications(true).catch(() => {});
      } catch {
        return;
      }
    }
    void router.navigate(applicationPath(id), true);
  }

  async send(mode: TextMode, text: string) {
    if (this.busy || this.blockedReason) return;
    this.drafts[mode] = '';
    this.openIntent = null;
    this.selectedItem = null;
    if (mode === 'job') {
      this.pendingText = text;
      await this.#view.scrollToBottom();
      await this.runTurn({
        text,
        ...(this.jobSource ? { source: this.jobSource } : {}),
        ...this.model
      });
      await tick();
      if (document.activeElement !== document.body) return;
      if (this.loadedId) this.#view.focusAction();
      else this.#view.focusComposer();
      return;
    }
    await this.#view.scrollToBottom();
    const started = await this.runTurn({ text, intent: mode, ...this.model });
    // Nothing was stored: give the text back instead of losing it.
    if (!started && !this.drafts[mode]) {
      this.drafts[mode] = text;
      this.openIntent = mode;
      return;
    }
    await this.#refocus(mode);
  }

  /** The used control is gone; the keyboard goes back to the action it belongs to. */
  async #refocus(id: ChatActionId) {
    await tick();
    if (document.activeElement === document.body) this.#view.focusAction(id);
  }

  async openText(intent: ChatIntent) {
    this.openIntent = intent;
    await tick();
    this.#view.focusComposer();
  }

  async closeText() {
    const intent = this.openIntent;
    this.openIntent = null;
    await tick();
    if (intent) this.#view.focusAction(intent);
  }

  runCommand(command: ChatCommand) {
    this.sheetOpen = false;
    void this.#view.scrollToBottom();
    return this.runTurn({ command, ...this.model });
  }

  async reanalyze(jobText: string) {
    this.sheetOpen = false;
    void this.#view.scrollToBottom();
    await this.runTurn({ command: 'reanalyze', jobText, ...this.model });
  }

  async runAction(id: ChatActionId) {
    const { application } = this;
    switch (id) {
      case 'edit':
      case 'question':
        return this.openText(id);
      case 'one_page':
        await this.runTurn({ text: ONE_PAGE_INSTRUCTION, intent: 'edit', ...this.model });
        break;
      case 'interview':
        await this.runTurn({ text: INTERVIEW_QUESTION, intent: 'question', ...this.model });
        break;
      case 'generate':
        await this.generate();
        break;
      case 'download':
        return this.download();
      case 'mark_sent':
        if (application) await this.tracking.register(application, { status: 'submitted' });
        break;
      case 'follow_up':
        if (application) this.tracking.show(application, 'follow-up');
        return;
      case 'update_status':
        if (application) this.tracking.show(application, 'news');
        return;
      case 'write_draft':
        await this.runCommand('proceed');
        break;
      case 'continue':
        await this.runCommand('continue');
    }
    await this.#refocus(id);
  }

  stop() {
    if (!this.#turn || !this.#runningTurnId) return;
    this.#stopping = api
      .stopTurn(this.#runningTurnId)
      .catch(() => toast.error('Não consegui avisar o servidor. A IA pode continuar trabalhando.'));
    this.#turn.abort();
    this.announcement = 'Resposta interrompida.';
    void tick().then(async () => {
      await tick();
      if (document.activeElement === document.body) this.#view.focusAction();
    });
  }

  /** Phones keep the résumé closed: its button says there is something new to see. */
  #noteResumeChange() {
    if (!this.isDesktop && !(this.sheetOpen && this.sideTab === 'resume')) this.panelNews = true;
  }

  /** Opens a side panel tab; phones get it as the bottom sheet. */
  openPanel(tab: SideTab) {
    this.sideTab = tab;
    if (!this.isDesktop) this.sheetOpen = true;
  }

  showChanges(itemIds: string[]) {
    this.selectedItem = null;
    this.revealItemIds = itemIds;
    this.openPanel('resume');
  }

  changesRevealed(found: boolean) {
    this.revealItemIds = null;
    if (!found) toast.push('Estas alterações não aparecem no currículo atual.', 'info');
  }

  download() {
    const application = this.application;
    if (!application) return;
    const link = document.createElement('a');
    link.href = application.hasPdf
      ? api.getPdfDownloadUrl(application.id)
      : api.getDocxDownloadUrl(application.id);
    link.download = '';
    link.click();
    this.downloaded = true;
  }

  /** Exports at once when nothing deserves a look first. */
  async generate() {
    const application = this.application;
    if (!this.loadedId || !application || !this.profile || this.busy) return;
    const upToDate = (application.hasDocx || application.hasPdf) && !documentsStale(application);
    const items = exportCheck(application, this.profile, this.defaultSectionOrder);
    if (upToDate || items.some(({ level }) => level === 'attention')) {
      this.exportCheckOpen = true;
      return;
    }
    await this.confirmGenerate();
  }

  /** Exports after the user went through the export check. */
  confirmGenerate() {
    this.exportCheckOpen = false;
    this.downloaded = false;
    return this.runTurn({ command: 'generate', ...this.model });
  }

  async restoreFromHistory(checkpoint: ChatCheckpoint) {
    if (!this.loadedId || this.busy) return;
    const id = this.loadedId;
    const confirmed = await confirmDialog.ask({
      title: 'Restaurar esta versão?',
      message: `O currículo volta para “${checkpoint.label}”. A versão atual continua no histórico, então dá para voltar a ela depois.`,
      confirmLabel: 'Restaurar',
      variant: 'primary'
    });
    if (confirmed && this.loadedId === id) await this.restore(checkpoint.id);
  }

  startEditing(item: PreviewItem) {
    this.selectedItem = null;
    this.sheetOpen = false;
    this.editing = { item, text: item.text };
  }

  async closeEditor() {
    if (this.editDirty) {
      const confirmed = await confirmDialog.ask({
        title: 'Descartar a edição?',
        message: 'O texto que você alterou não foi salvo.',
        confirmLabel: 'Descartar',
        cancelLabel: 'Continuar editando',
        variant: 'warning'
      });
      if (!confirmed) return;
    }
    this.editing = null;
  }

  retry() {
    if (this.localError && !this.loadedId) {
      const text = this.drafts.job.trim();
      this.localError = null;
      if (text) void this.send('job', text);
      return;
    }
    void this.runTurn({ retry: true, ...this.model });
  }

  /** Runs a short request that changes the plan, one at a time and only for this page. */
  async #mutate(
    run: (id: string) => Promise<ChatMutationResult>,
    failure: string
  ): Promise<boolean> {
    const id = this.loadedId;
    if (!id) return false;
    if (this.busy) {
      // A second click on the same button needs no message.
      if (this.running) toast.push('Aguarde a IA terminar para mudar o currículo.', 'info');
      return false;
    }
    const token = this.#loadSeq;
    this.mutating = true;
    this.#revision++;
    try {
      const result = await run(id);
      if (token !== this.#loadSeq) return false;
      this.application = result.application;
      this.checkpoints = result.checkpoints;
      for (const message of result.messages) {
        this.messages = upsertMessage(this.messages, message);
        this.#announce(message);
      }
      if (result.messages.length) this.#noteResumeChange();
      this.selectedItem = null;
      void this.#view.followMessages();
      return true;
    } catch (err) {
      if (token === this.#loadSeq) toast.error(err instanceof Error ? err.message : failure);
      return false;
    } finally {
      if (token === this.#loadSeq) this.mutating = false;
    }
  }

  restore(checkpointId: string) {
    return this.#mutate(
      (id) => api.restoreCheckpoint(id, checkpointId),
      'Não foi possível restaurar a versão.'
    );
  }

  undo(messageId: string, changeIndexes?: number[]) {
    return this.#mutate(
      (id) => api.undoChanges(id, { messageId, ...(changeIndexes ? { changeIndexes } : {}) }),
      'Não foi possível desfazer.'
    );
  }

  async changeItems(input: ChatManualItemsInput) {
    const saved = await this.#mutate(
      (id) => api.manualItems(id, input),
      'Não foi possível mudar o currículo.'
    );
    // Points at the passage in its new place.
    if (saved && 'move' in input) this.revealItemIds = [input.move.itemId];
  }

  async setFocus(requirementId: string, focus: RequirementFocus) {
    const id = this.loadedId;
    if (!id || this.busy) return;
    const token = this.#loadSeq;
    this.mutating = true;
    this.#revision++;
    try {
      const updated = await api.setRequirementFocus(id, { requirementId, focus });
      if (token !== this.#loadSeq) return;
      this.application = updated;
      if (updated.tailoringPlan) this.prioritiesPending = true;
      else toast.success('Prioridade salva. O rascunho vai segui-la.');
    } catch (err) {
      if (token === this.#loadSeq) {
        toast.error(err instanceof Error ? err.message : 'Não foi possível salvar a prioridade.');
      }
    } finally {
      if (token === this.#loadSeq) this.mutating = false;
    }
  }

  async applyPriorities() {
    if (!this.application || this.busy) return;
    this.sheetOpen = false;
    void this.#view.scrollToBottom();
    const started = await this.runTurn({
      text: prioritiesInstruction(this.application),
      intent: 'edit',
      ...this.model
    });
    if (started) this.prioritiesPending = false;
  }

  async declareEvidence(requirementId: string, answer: string) {
    this.sheetOpen = false;
    void this.#view.scrollToBottom();
    await this.runTurn({
      command: 'add_evidence',
      evidence: { requirementId, answer },
      ...this.model
    });
  }

  draftPassage(item: PreviewItem, intent: ChatIntent, text: string) {
    this.passageDrafts[item.itemId] = {
      ...(this.passageDrafts[item.itemId] ?? EMPTY_PASSAGE),
      [intent]: text
    };
  }

  draftAnswer(messageId: string, questionId: string, text: string) {
    this.answerDrafts[messageId] = { ...this.answerDrafts[messageId], [questionId]: text };
  }

  async askAboutPassage(item: PreviewItem, intent: ChatIntent, text: string) {
    if (this.busy || this.blockedReason) return;
    this.draftPassage(item, intent, '');
    this.selectedItem = null;
    this.sheetOpen = false;
    await this.#view.scrollToBottom();
    const { itemId, label, text: current } = item;
    const started = await this.runTurn({
      text,
      intent,
      references: [{ itemId, label, text: current }],
      ...this.model
    });
    // Nothing was stored: the text waits on the passage.
    if (!started) this.draftPassage(item, intent, text);
    await this.#refocus(intent);
  }

  async saveEdit() {
    if (!this.editing?.text.trim()) return;
    const { item, text } = this.editing;
    const saved = await this.#mutate(
      (id) => api.manualEdit(id, { itemId: item.itemId, text: text.trim() }),
      'Não foi possível salvar a edição.'
    );
    if (saved) this.editing = null;
  }

  /** Where the job was found. It stays editable while the AI works: no turn depends on it. */
  async setSource(source: ApplicationSource | null) {
    const target = this.application;
    if (!target) return;
    try {
      await appState.updateApplicationSource(target.id, source);
      if (this.application?.id === target.id) this.application = { ...this.application, source };
      toast.success(source ? 'Origem da vaga salva.' : 'Origem da vaga removida.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar a origem da vaga');
    }
  }

  /** The Master Profile took an answer: the application and profile come back updated. */
  profileAdded(updated: ApplicationDetail, updatedProfile: FullProfile) {
    this.application = updated;
    appState.setProfile(updatedProfile);
  }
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
      onClick: () => void router.navigate(applicationPath(id))
    }
  );
}
