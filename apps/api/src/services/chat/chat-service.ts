import crypto from 'node:crypto';
import {
  normalizeModelChoice,
  CHAT_HISTORY_WINDOW,
  requirementQuestion,
  type ApplicationDetail,
  type ChatCompareResult,
  type ChatManualEditInput,
  type ChatManualItemsInput,
  type ChatMessage,
  type ChatMutationResult,
  type ChatRequest,
  type ChatThread,
  type ChatTurnInput,
  type ChatUndoInput,
  type RequirementFocusInput
} from '@contrate-me/shared';
import { HttpError } from '../../lib/http-error.js';
import { toUserError, type UserError } from '../../lib/user-error.js';
import * as applicationRepo from '../../repositories/application-repository.js';
import type { ApplicationRow } from '../../repositories/application-repository.js';
import * as chatRepo from '../../repositories/chat-repository.js';
import { withAiContext, type AiBudgetWarning } from '../ai/ai-context.js';
import { BUDGET_EXCEEDED_CODE, BUDGET_EXCEEDED_MESSAGE } from '../ai/budget-guard.js';
import { requestSignal } from '../ai/request-signal.js';
import { assertJobText, rowFit } from '../application-service.js';
import { runCommand } from './commands/index.js';
import { continuePipeline } from './commands/pipeline.js';
import {
  answersText,
  BUSY_MESSAGE,
  COMMAND_TEXT,
  DIAGNOSIS_CHANGED_MESSAGE,
  NO_DRAFT_MESSAGE,
  STATUS
} from './copy.js';
import { assertCurrentQuestions } from './evidence-answers.js';
import {
  compareCheckpoints,
  manualEdit,
  manualItems,
  restorePlan,
  undoChanges
} from './plan-mutations.js';
import { PlanStore, rowPlan, rowQuestions } from './plan-store.js';
import { ChatAbortedError, ChatTurn, type ChatEmit, type ChatServiceDeps } from './turn.js';

export type { ChatEmit, ChatServiceDeps } from './turn.js';

/** A pasted link on its own is a job URL to read; anything else is the posting text. */
const URL_ONLY = /^https?:\/\/\S+$/i;

function inputRequest({
  intent,
  command,
  answers = [],
  jobText,
  evidence
}: ChatTurnInput): ChatRequest {
  return intent
    ? { intent }
    : {
        command: command ?? 'continue',
        answers,
        ...(jobText ? { jobText } : {}),
        ...(evidence ? { evidence } : {})
      };
}

/**
 * Runs the application chat. Each turn stores the user's message with what it asks
 * for (a command, a résumé edit or a question), carries that out through
 * `commands/`, and stores the assistant's answer with its cards. The model never
 * picks the action. Every plan change adds a checkpoint.
 *
 * The turn lock below lives in memory: the app is local-first and runs as a single
 * process, so one lock per application is enough.
 */
export class ChatService {
  /** Applications with a turn in flight: one turn, restore or edit at a time. */
  private readonly active = new Set<string>();
  private readonly store: PlanStore;

  constructor(private readonly deps: ChatServiceDeps) {
    this.store = new PlanStore(deps);
  }

  /** Rejects a second turn, a restore or an edit while a turn is still running. */
  assertIdle(id: string): void {
    if (this.active.has(id)) throw new HttpError(409, BUSY_MESSAGE);
  }

  /** Rejects a turn that cannot run, before anything is stored or streamed. */
  async assertCanRun(id: string, input: ChatTurnInput): Promise<void> {
    this.assertIdle(id);
    const needsPlan = input.intent === 'edit' || input.command === 'generate';
    if (needsPlan && !rowPlan(await this.store.requireRow(id))) {
      throw new HttpError(400, NO_DRAFT_MESSAGE);
    }
    if (input.command === 'reanalyze') assertJobText(input.jobText ?? '');
    if (input.answers?.length) {
      assertCurrentQuestions(rowQuestions(await this.store.requireRow(id)), input.answers);
    }
    if (input.evidence) await this.requirementText(id, input.evidence.requirementId);
  }

  /** A requirement of the current diagnosis; ids change when the job is assessed again. */
  private async requirementText(id: string, requirementId: string): Promise<string> {
    const row = await this.store.requireRow(id);
    const requirement = rowFit(row)?.requirements.find((item) => item.id === requirementId);
    if (!requirement || !row.evidenceQuestionsJson) {
      throw new HttpError(409, DIAGNOSIS_CHANGED_MESSAGE);
    }
    return requirement.text;
  }

  /** The friendly version of an error; the original goes to the log. */
  private userError(err: unknown): UserError {
    if (!(err instanceof HttpError)) this.deps.logError?.(err);
    const error = toUserError(err);
    if (error.code === BUDGET_EXCEEDED_CODE) {
      return {
        message: error.message || BUDGET_EXCEEDED_MESSAGE,
        retryable: false,
        code: BUDGET_EXCEEDED_CODE
      };
    }
    return error;
  }

  /** Emits a budget warning status event at most once per turn. */
  private budgetWarningEmitter(emit: ChatEmit): (status: AiBudgetWarning) => void {
    let warned = false;
    return ({ ratio }) => {
      if (warned) return;
      warned = true;
      const pct = Math.min(99, Math.round(ratio * 100));
      emit({
        type: 'status',
        stage: 'budget_warning',
        message: `Atenção: você já usou ${pct}% do orçamento mensal de IA. Ajuste o limite em Configurações.`
      });
    };
  }

  async getThread(id: string): Promise<ChatThread> {
    await this.store.requireRow(id);
    await this.store.ensureInitialCheckpoint(id);
    const messages = await chatRepo.listMessages(this.deps.db, id);
    const last = messages.at(-1);
    // No reply and no turn running: the server stopped halfway, so offer to send it again.
    if (last?.role === 'user' && last.status === 'ok' && !this.active.has(id)) {
      await chatRepo.updateMessageStatus(this.deps.db, last.id, 'interrupted');
      last.status = 'interrupted';
    }
    return {
      messages,
      checkpoints: await chatRepo.listCheckpoints(this.deps.db, id)
    };
  }

  /** Holds the turn lock of an application while `body` runs. */
  private async locked(id: string, body: () => Promise<void>): Promise<void> {
    this.active.add(id);
    try {
      await body();
    } finally {
      this.active.delete(id);
    }
  }

  /**
   * The first message of a new application: a job URL or the posting text. The
   * application exists only once the job was read and analyzed, so a failure
   * here stores nothing and is reported as an error event. A stop stores nothing either.
   */
  async startApplication(input: ChatTurnInput, emit: ChatEmit, signal: AbortSignal): Promise<void> {
    const text = input.text.trim();
    const isUrl = URL_ONLY.test(text);
    emit({
      type: 'status',
      stage: isUrl ? 'reading' : 'analyzing',
      message: isUrl ? STATUS.readingUrl : STATUS.analyzing
    });
    const userMessageId = crypto.randomUUID();
    const onBudgetWarning = this.budgetWarningEmitter(emit);
    let created: ApplicationDetail;
    try {
      created = await withAiContext({ chatMessageId: userMessageId, onBudgetWarning }, () =>
        requestSignal.run(signal, () =>
          this.deps.applications.createAndAnalyze({
            jobUrl: isUrl ? text : '',
            rawJobText: isUrl ? '' : text,
            ...(input.model ? { model: input.model } : {}),
            ...(input.reasoning ? { reasoning: input.reasoning } : {})
          })
        )
      );
    } catch (err) {
      if (signal.aborted) return;
      const { message, code } = this.userError(err);
      emit({ type: 'error', message, ...(code ? { code } : {}) });
      return;
    }
    const turn = this.turn(
      created.id,
      { model: created.modelUsed, reasoning: created.reasoningUsed },
      signal,
      emit
    );
    await this.locked(created.id, async () => {
      const userMessage = await turn.post({
        id: userMessageId,
        role: 'user',
        text,
        // Trying again after the job was read resumes the stages that are missing.
        request: { command: 'continue', answers: [] }
      });
      await this.guarded(turn, userMessage, () => continuePipeline(turn));
    });
  }

  /** One turn on an existing application: an edit, a question, a command or a retry. */
  async runTurn(
    applicationId: string,
    input: ChatTurnInput,
    emit: ChatEmit,
    signal: AbortSignal
  ): Promise<void> {
    const row = await this.store.requireRow(applicationId);
    this.assertIdle(applicationId);
    await this.locked(applicationId, () => this.runTurnLocked(row, input, emit, signal));
  }

  private turn(
    applicationId: string,
    model: ChatTurn['model'],
    signal: AbortSignal,
    emit: ChatEmit
  ): ChatTurn {
    return new ChatTurn(this.deps, this.store, applicationId, model, signal, emit);
  }

  private async runTurnLocked(
    row: ApplicationRow,
    input: ChatTurnInput,
    emit: ChatEmit,
    signal: AbortSignal
  ): Promise<void> {
    const applicationId = row.id;
    await this.store.ensureInitialCheckpoint(applicationId);
    const stored = applicationRepo.rowModelChoice(row);
    const turn = this.turn(
      applicationId,
      normalizeModelChoice({
        model: input.model ?? stored.model,
        reasoning: input.reasoning ?? stored.reasoning
      }),
      signal,
      emit
    );

    // A retry reuses the last user message instead of storing it again.
    const lastUser = input.retry
      ? (await chatRepo.recentMessages(this.deps.db, applicationId, CHAT_HISTORY_WINDOW))
          .filter(({ role }) => role === 'user')
          .at(-1)
      : undefined;
    const request = lastUser ? await this.retryRequest(row, lastUser.id) : inputRequest(input);
    const references = lastUser?.references ?? input.references;
    const text =
      lastUser?.text ?? ('command' in request ? await this.commandText(row, request) : input.text);
    let userMessage: ChatMessage | null = lastUser ?? null;
    if (lastUser) {
      await chatRepo.updateMessageStatus(this.deps.db, lastUser.id, 'ok');
    } else if (text) {
      userMessage = await turn.post({ role: 'user', text, references, request });
    }

    await this.guarded(turn, userMessage, () =>
      runCommand(turn, request, { text, references, userMessageId: userMessage?.id })
    );
  }

  /**
   * What a retry runs. Until the questions are ready it resumes the pipeline,
   * because `continue` leaves no message to repeat. Later it repeats the stored
   * request, as it does for a new job text that was not stored yet; messages older
   * than the guided chat have none and never edit.
   */
  private async retryRequest(row: ApplicationRow, messageId: string): Promise<ChatRequest> {
    const request = await chatRepo.messageRequest(this.deps.db, messageId);
    const newJobText =
      request && 'command' in request && request.command === 'reanalyze'
        ? request.jobText !== row.rawJobText
        : false;
    if (!rowPlan(row) && !row.evidenceQuestionsJson && !newJobText) {
      return { command: 'continue', answers: [] };
    }
    return request ?? { intent: 'question' };
  }

  /** What a button shows as the user's message; `continue` shows nothing. */
  private async commandText(
    row: ApplicationRow,
    { command, answers, evidence }: Extract<ChatRequest, { command: unknown }>
  ): Promise<string> {
    if (command === 'continue') return '';
    if (evidence) {
      const requirement = await this.requirementText(row.id, evidence.requirementId);
      return `${requirementQuestion(requirement)}\n${evidence.answer}`;
    }
    return answersText(rowQuestions(row), answers) || COMMAND_TEXT[command];
  }

  /** Runs a turn body: a stop marks the user's message, a failure posts an error bubble. */
  private async guarded(
    turn: ChatTurn,
    userMessage: ChatMessage | null,
    body: () => Promise<void>
  ): Promise<void> {
    try {
      // The AI client reads the stop signal and usage identifiers from AsyncLocalStorage.
      await withAiContext(
        {
          applicationId: turn.applicationId,
          chatMessageId: userMessage?.id,
          onBudgetWarning: this.budgetWarningEmitter(turn.emit)
        },
        () => requestSignal.run(turn.signal, body)
      );
    } catch (err) {
      if (turn.signal.aborted || err instanceof ChatAbortedError) {
        if (userMessage) {
          await chatRepo.updateMessageStatus(this.deps.db, userMessage.id, 'interrupted');
        }
        return;
      }
      const { message, retryable, code } = this.userError(err);
      await turn.post({
        role: 'assistant',
        text: '',
        status: 'error',
        cards: [{ kind: 'error', message, retryable, ...(code ? { code } : {}) }]
      });
    }
    turn.emit({
      type: 'done',
      application: await this.deps.applications.getById(turn.applicationId),
      checkpoints: await chatRepo.listCheckpoints(this.deps.db, turn.applicationId)
    });
  }

  /** Checks shared by every mutation outside a turn. */
  private async beforeMutation(id: string): Promise<void> {
    await this.store.requireRow(id);
    this.assertIdle(id);
    await this.store.ensureInitialCheckpoint(id);
  }

  /** Puts a checkpoint's plan back as a new checkpoint; later ones stay restorable. */
  async restore(id: string, checkpointId: string): Promise<ChatMutationResult> {
    await this.beforeMutation(id);
    return restorePlan(this.deps.db, this.store, id, checkpointId);
  }

  /** Undoes changes of one message on top of the current plan, as a new checkpoint. */
  async undo(id: string, input: ChatUndoInput): Promise<ChatMutationResult> {
    await this.beforeMutation(id);
    return undoChanges(this.deps.db, this.store, id, input);
  }

  /** What changed from one stored version to another. */
  async compare(id: string, from: string, to: string): Promise<ChatCompareResult> {
    await this.store.requireRow(id);
    return compareCheckpoints(this.deps.db, this.store, id, from, to);
  }

  /** A quick text fix from the preview, checkpointed like any other change. */
  async manualEdit(id: string, input: ChatManualEditInput): Promise<ChatMutationResult> {
    await this.beforeMutation(id);
    return manualEdit(this.deps.db, this.store, id, input);
  }

  /** Shows, hides or moves items without the AI, as one version. */
  async manualItems(id: string, input: ChatManualItemsInput): Promise<ChatMutationResult> {
    await this.beforeMutation(id);
    return manualItems(this.deps.db, this.store, id, input);
  }

  /** The user's priority for a requirement; the next draft or edit follows it. */
  async setFocus(
    id: string,
    { requirementId, focus }: RequirementFocusInput
  ): Promise<ApplicationDetail> {
    await this.store.requireRow(id);
    // A diagnosis running now would store its own copy over this choice.
    this.assertIdle(id);
    if (
      !rowFit(await this.store.requireRow(id))?.requirements.some(
        (item) => item.id === requirementId
      )
    ) {
      throw new HttpError(404, 'Requisito não encontrado. Recarregue a página.');
    }
    return this.deps.applications.saveFitFocus(id, { [requirementId]: focus });
  }
}
