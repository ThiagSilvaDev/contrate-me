import {
  normalizeModelChoice,
  CHAT_HISTORY_WINDOW,
  applyManualPlanEdit,
  applyPlanVisibility,
  diffPlans,
  movePlanBullet,
  requirementQuestion,
  revertPlanChanges,
  undoneChanges,
  withPlanHeadline,
  type ApplicationDetail,
  type ChatAnswer,
  type ChatCard,
  type ChatCompareResult,
  type ChatEvidence,
  type ChatManualEditInput,
  type ChatManualItemsInput,
  type ChatMessage,
  type ChatMutationResult,
  type ChatRequest,
  type ChatStage,
  type ChatThread,
  type ChatTurnEvent,
  type ChatTurnInput,
  type ChatUndoInput,
  type EvidenceQuestion,
  type FitAssessment,
  type ModelChoice,
  type PlanChange,
  type RejectedChange,
  type RequirementFocusInput,
  type TailoringPlan
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import { plural } from '../lib/plural.js';
import { toUserError, type UserError } from '../lib/user-error.js';
import * as applicationRepo from '../repositories/application-repository.js';
import type { ApplicationRow } from '../repositories/application-repository.js';
import { requestSignal } from './ai/request-signal.js';
import * as chatRepo from '../repositories/chat-repository.js';
import type { NewChatMessage, NewCheckpoint } from '../repositories/chat-repository.js';
import { getFullProfile } from '../repositories/profile-repository.js';
import {
  basePlan,
  type ChatEditResult,
  type ChatTurnContext,
  type DeepSeekClientInterface,
  type RewriteRejection
} from './ai/index.js';
import {
  assertJobText,
  requireJobAnalysis,
  rowFit,
  rowInstructionSkills,
  sizeTarget,
  type ApplicationService
} from './application-service.js';

export type ChatEmit = (event: ChatTurnEvent) => void;

export interface ChatServiceDeps {
  db: AppDatabase;
  deepseek: DeepSeekClientInterface;
  applications: ApplicationService;
  /** Receives the original error behind each friendly message. */
  logError?: (err: unknown) => void;
}

/** The user stopped the turn: nothing it would still store is kept. */
class ChatAbortedError extends Error {
  constructor() {
    super('Turno interrompido.');
  }
}

/** A pasted link on its own is a job URL to read; anything else is the posting text. */
const URL_ONLY = /^https?:\/\/\S+$/i;

/** What a button command shows as the user's message. */
const COMMAND_TEXT = {
  proceed: 'Pode seguir.',
  generate: 'Gerar Word e PDF.',
  reassess: 'Refazer o diagnóstico.',
  ask_questions: 'Buscar novas perguntas.',
  reanalyze: 'Atualizei o texto da vaga.',
  add_evidence: 'Tenho experiência com um requisito.'
} as const;

/** What the model is asked when evidence answers arrive after the first draft. */
const USE_ANSWERS_INSTRUCTION =
  'Use estas respostas no currículo, onde elas fortalecerem a candidatura. Elas substituem respostas anteriores às mesmas perguntas:';

/** Longest text of an earlier message the model sees. */
const MAX_HISTORY_ENTRY_LENGTH = 1500;

/** Stands for the pasted job posting in the conversation: it is not the user's own words. */
const JOB_POSTING_MARKER = '[job posting sent by the user, see jobAnalysis]';

const STALE_QUESTIONS_MESSAGE =
  'Estas perguntas foram substituídas por outras. Responda às perguntas mais recentes da conversa.';

const PLAN_CHANGED_MESSAGE =
  'O currículo mudou enquanto a IA trabalhava. Nada foi substituído; tente de novo.';

const NOTHING_UNDONE_MESSAGE =
  'Este trecho mudou depois. Edite-o direto no currículo ou restaure uma versão no Histórico.';

interface Turn {
  applicationId: string;
  model: ModelChoice;
  signal: AbortSignal;
  emit: ChatEmit;
}

/** The user's message behind a turn: what it says and what it points at. */
interface TurnMessage {
  text: string;
  references: ChatMessage['references'];
  userMessageId?: string;
}

/** What the model made of an edit, and the stored plan it worked on. */
interface PlanEdit {
  result: ChatEditResult;
  basedOn: string | null;
}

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

/** Each answered question with its answer, as the chat shows it. */
function answersText(questions: EvidenceQuestion[], answers: ChatAnswer[]): string {
  const byId = new Map(questions.map(({ id, question }) => [id, question]));
  return answers
    .flatMap(({ questionId, answer }) => {
      const question = byId.get(questionId);
      return question ? [`${question}\n${answer}`] : [];
    })
    .join('\n\n');
}

/** What saving answers means, before the cards that offer them to the Master Profile. */
function answersNoted(count: number): string {
  return count === 1
    ? 'Anotei a sua resposta: ela vale só para este currículo. A aderência só muda depois que você a adicionar ao Perfil mestre e refizer o diagnóstico.'
    : 'Anotei as suas respostas: elas valem só para este currículo. A aderência só muda depois que você as adicionar ao Perfil mestre e refizer o diagnóstico.';
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function listNames(names: string[]): string {
  return new Intl.ListFormat('pt-BR').format(names);
}

function fitCard(fit: FitAssessment): ChatCard {
  const { reasoningContent: _reasoning, ...rest } = fit;
  return { kind: 'fit', fit: rest };
}

/** What the card below does not say at a glance; the score itself is only on the card. */
function fitText(fit: FitAssessment): string {
  const required = fit.requirements.filter(({ priority }) => priority === 'required');
  const missing = required.filter(({ status }) => status === 'missing').length;
  const gaps = missing
    ? `Faltam evidências no seu perfil para ${plural(missing, 'requisito obrigatório', 'requisitos obrigatórios')}.`
    : required.length
      ? 'Todos os requisitos obrigatórios têm evidência no seu perfil.'
      : 'A vaga não traz requisitos obrigatórios.';
  return [gaps, fit.strategySummary].filter(Boolean).join(' ');
}

/** One line per card, so the model knows what the app showed in earlier turns. */
function cardSummary(card: ChatCard): string {
  switch (card.kind) {
    case 'job':
      return `[job analyzed: ${card.analysis.title}]`;
    case 'fit':
      return `[fit diagnosis: ${Math.round(card.fit.matchScore)}%]`;
    case 'questions':
      return `[evidence questions asked: ${card.questions.map(({ id }) => id).join(', ')}]`;
    case 'changes':
      return `[plan changes applied${card.draft ? ' as the first draft' : ''}: ${card.changes.length}]`;
    case 'profile_suggestion':
      return `[Master Profile suggestion for ${card.questionId}]`;
    case 'documents':
      return '[Word and PDF generated]';
    case 'restore':
      return `[plan restored to: ${card.label}]`;
    case 'undo':
      return `[plan changes undone: ${card.changeIndexes.length}]`;
    case 'edit_suggestion':
      return `[résumé change offered, not applied: ${card.instruction}]`;
    case 'error':
      return `[error: ${card.message}]`;
  }
}

/** The message that sent the job of a new application, recognized by the job card that follows. */
function jobPostingMessage([first, ...rest]: ChatMessage[]): ChatMessage | undefined {
  if (first?.role !== 'user') return undefined;
  const nextTurn = rest.findIndex(({ role }) => role === 'user');
  const replies = nextTurn === -1 ? rest : rest.slice(0, nextTurn);
  const read = replies.some(({ cards }) => cards.some(({ kind }) => kind === 'job'));
  return read ? first : undefined;
}

function conversationEntry({ role, text, cards }: ChatMessage, isJobPosting: boolean) {
  const shown = isJobPosting ? JOB_POSTING_MARKER : text;
  return {
    role,
    text: clip(
      [shown, ...cards.map(cardSummary)].filter(Boolean).join(' '),
      MAX_HISTORY_ENTRY_LENGTH
    )
  };
}

function rejectionText(rejection: RewriteRejection): string {
  switch (rejection.reason) {
    case 'evidence':
      return 'Sem fonte válida no perfil.';
    case 'length':
      return `Mais longo que ${rejection.limit} caracteres.`;
    case 'number':
      return `${rejection.values.length === 1 ? 'Número' : 'Números'} sem fonte no perfil: ${rejection.values.join(', ')}.`;
    case 'term':
      return `${rejection.values.length === 1 ? 'Termo' : 'Termos'} sem fonte no perfil: ${rejection.values.join(', ')}.`;
  }
}

/** Labels the guard's rejections with the item names the user knows. */
function rejectedChanges(plan: TailoringPlan, rejections: RewriteRejection[]): RejectedChange[] {
  const labels = new Map<string, string>([
    ['summary', 'Resumo'],
    ['headline', 'Título']
  ]);
  for (const record of plan.experiences) {
    const label = [record.role, record.company].filter(Boolean).join(' · ');
    record.bullets.forEach(({ id }) => labels.set(id, label));
  }
  for (const record of plan.projects) {
    record.bullets.forEach(({ id }) => labels.set(id, record.name));
  }
  const seen = new Set<string>();
  return rejections.flatMap((rejection) => {
    if (seen.has(rejection.id)) return [];
    seen.add(rejection.id);
    return [
      {
        itemId: rejection.id,
        label: labels.get(rejection.id) ?? rejection.id,
        reason: rejectionText(rejection)
      }
    ];
  });
}

function draftText(changes: PlanChange[]): string {
  return changes.length
    ? `Pronto: escrevi o primeiro rascunho, com ${plural(changes.length, 'ajuste', 'ajustes')} em relação ao seu Perfil mestre. Veja o currículo ao lado e peça os ajustes que quiser.`
    : 'Pronto: o primeiro rascunho segue o seu Perfil mestre como está. Peça os ajustes que quiser.';
}

/**
 * Runs the application chat. Each turn stores the user's message with what it asks
 * for (a command, a résumé edit or a question), carries that out, and stores the
 * assistant's answer with its cards. The model never picks the action. Every plan
 * change adds a checkpoint.
 */
export class ChatService {
  /** Applications with a turn in flight: one turn, restore or edit at a time. */
  private readonly active = new Set<string>();

  constructor(private readonly deps: ChatServiceDeps) {}

  /** Rejects a second turn, a restore or an edit while a turn is still running. */
  assertIdle(id: string): void {
    if (this.active.has(id)) {
      throw new HttpError(
        409,
        'A IA ainda está respondendo nesta candidatura. Aguarde ou pare a resposta.'
      );
    }
  }

  /** Rejects a turn that cannot run, before anything is stored or streamed. */
  assertCanRun(id: string, input: ChatTurnInput): void {
    this.assertIdle(id);
    const needsPlan = input.intent === 'edit' || input.command === 'generate';
    if (needsPlan && !this.rowPlan(this.requireRow(id))) {
      throw new HttpError(400, 'Ainda não há um rascunho do currículo.');
    }
    if (input.command === 'reanalyze') assertJobText(input.jobText ?? '');
    if (input.answers?.length) this.assertCurrentQuestions(id, input.answers);
    if (input.evidence) this.requirementText(id, input.evidence.requirementId);
  }

  /** A requirement of the current diagnosis; ids change when the job is assessed again. */
  private requirementText(id: string, requirementId: string): string {
    const row = this.requireRow(id);
    const requirement = rowFit(row)?.requirements.find((item) => item.id === requirementId);
    if (!requirement || !row.evidenceQuestionsJson) {
      throw new HttpError(409, 'O diagnóstico mudou. Abra a aba Vaga e tente de novo.');
    }
    return requirement.text;
  }

  /** Answers to questions that were replaced are refused, not dropped in silence. */
  private assertCurrentQuestions(id: string, answers: ChatAnswer[]): void {
    const known = new Set(this.questions(this.requireRow(id)).map((question) => question.id));
    if (answers.some(({ questionId }) => !known.has(questionId))) {
      throw new HttpError(409, STALE_QUESTIONS_MESSAGE);
    }
  }

  /** The friendly version of an error; the original goes to the log. */
  private userError(err: unknown): UserError {
    if (!(err instanceof HttpError)) this.deps.logError?.(err);
    return toUserError(err);
  }

  private requireRow(id: string): ApplicationRow {
    const row = applicationRepo.findById(this.deps.db, id);
    if (!row) throw new HttpError(404, 'Candidatura não encontrada');
    return row;
  }

  private rowPlan(row: ApplicationRow): TailoringPlan | null {
    return applicationRepo.parseJsonOrNull<TailoringPlan>(row.tailoringPlanJson);
  }

  /** Applications drafted before the chat get their current plan as the first checkpoint. */
  private ensureInitialCheckpoint(id: string): void {
    if (chatRepo.latestCheckpoint(this.deps.db, id)) return;
    const plan = this.rowPlan(this.requireRow(id));
    if (!plan) return;
    chatRepo.insertCheckpoint(this.deps.db, id, {
      origin: 'initial',
      label: 'Versão salva antes do chat',
      changeCount: 0,
      plan
    });
  }

  getThread(id: string): ChatThread {
    this.requireRow(id);
    this.ensureInitialCheckpoint(id);
    const messages = chatRepo.listMessages(this.deps.db, id);
    const last = messages.at(-1);
    // No reply and no turn running: the server stopped halfway, so offer to send it again.
    if (last?.role === 'user' && last.status === 'ok' && !this.active.has(id)) {
      chatRepo.updateMessageStatus(this.deps.db, last.id, 'interrupted');
      last.status = 'interrupted';
    }
    return {
      messages,
      checkpoints: chatRepo.listCheckpoints(this.deps.db, id)
    };
  }

  private post(turn: Pick<Turn, 'applicationId' | 'emit'>, message: NewChatMessage): ChatMessage {
    const stored = chatRepo.insertMessage(this.deps.db, turn.applicationId, message);
    turn.emit({ type: 'message', message: stored });
    return stored;
  }

  private status(turn: Turn, stage: ChatStage, message: string): void {
    this.check(turn);
    turn.emit({ type: 'status', stage, message });
  }

  private check(turn: Turn): void {
    if (turn.signal.aborted) throw new ChatAbortedError();
  }

  private done(turn: Turn): void {
    turn.emit({
      type: 'done',
      application: this.deps.applications.getById(turn.applicationId),
      checkpoints: chatRepo.listCheckpoints(this.deps.db, turn.applicationId)
    });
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
      message: isUrl ? 'Lendo a vaga no link…' : 'Analisando a vaga…'
    });
    let created: ApplicationDetail;
    try {
      created = await requestSignal.run(signal, () =>
        this.deps.applications.createAndAnalyze({
          jobUrl: isUrl ? text : '',
          rawJobText: isUrl ? '' : text,
          ...(input.model ? { model: input.model } : {}),
          ...(input.reasoning ? { reasoning: input.reasoning } : {})
        })
      );
    } catch (err) {
      if (signal.aborted) return;
      const { message, code } = this.userError(err);
      emit({ type: 'error', message, ...(code ? { code } : {}) });
      return;
    }
    const turn: Turn = {
      applicationId: created.id,
      model: { model: created.modelUsed, reasoning: created.reasoningUsed },
      signal,
      emit
    };
    this.active.add(created.id);
    try {
      const userMessage = this.post(turn, {
        role: 'user',
        text,
        // Trying again after the job was read resumes the stages that are missing.
        request: { command: 'continue', answers: [] }
      });
      await this.guarded(turn, userMessage, () => this.continuePipeline(turn));
    } finally {
      this.active.delete(created.id);
    }
  }

  /** One turn on an existing application: an edit, a question, a command or a retry. */
  async runTurn(
    applicationId: string,
    input: ChatTurnInput,
    emit: ChatEmit,
    signal: AbortSignal
  ): Promise<void> {
    const row = this.requireRow(applicationId);
    this.assertIdle(applicationId);
    this.active.add(applicationId);
    try {
      await this.runTurnLocked(row, input, emit, signal);
    } finally {
      this.active.delete(applicationId);
    }
  }

  private async runTurnLocked(
    row: ApplicationRow,
    input: ChatTurnInput,
    emit: ChatEmit,
    signal: AbortSignal
  ): Promise<void> {
    const applicationId = row.id;
    this.ensureInitialCheckpoint(applicationId);
    const stored = applicationRepo.rowModelChoice(row);
    const turn: Turn = {
      applicationId,
      model: normalizeModelChoice({
        model: input.model ?? stored.model,
        reasoning: input.reasoning ?? stored.reasoning
      }),
      signal,
      emit
    };

    // A retry reuses the last user message instead of storing it again.
    const lastUser = input.retry
      ? chatRepo
          .recentMessages(this.deps.db, applicationId, CHAT_HISTORY_WINDOW)
          .filter(({ role }) => role === 'user')
          .at(-1)
      : undefined;
    const request = lastUser ? this.retryRequest(row, lastUser.id) : inputRequest(input);
    const references = lastUser?.references ?? input.references;
    const text =
      lastUser?.text ?? ('command' in request ? this.commandText(row, request) : input.text);
    let userMessage: ChatMessage | null = lastUser ?? null;
    if (lastUser) {
      chatRepo.updateMessageStatus(this.deps.db, lastUser.id, 'ok');
    } else if (text) {
      userMessage = this.post(turn, { role: 'user', text, references, request });
    }

    await this.guarded(turn, userMessage, () =>
      this.dispatch(turn, request, { text, references, userMessageId: userMessage?.id })
    );
  }

  /**
   * What a retry runs. Until the questions are ready it resumes the pipeline,
   * because `continue` leaves no message to repeat. Later it repeats the stored
   * request, as it does for a new job text that was not stored yet; messages older
   * than the guided chat have none and never edit.
   */
  private retryRequest(row: ApplicationRow, messageId: string): ChatRequest {
    const request = chatRepo.messageRequest(this.deps.db, messageId);
    const newJobText =
      request && 'command' in request && request.command === 'reanalyze'
        ? request.jobText !== row.rawJobText
        : false;
    if (!this.rowPlan(row) && !row.evidenceQuestionsJson && !newJobText) {
      return { command: 'continue', answers: [] };
    }
    return request ?? { intent: 'question' };
  }

  private questions(row: ApplicationRow): EvidenceQuestion[] {
    return applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson)?.questions ?? [];
  }

  /** What a button shows as the user's message; `continue` shows nothing. */
  private commandText(
    row: ApplicationRow,
    { command, answers, evidence }: Extract<ChatRequest, { command: unknown }>
  ): string {
    if (command === 'continue') return '';
    if (evidence) {
      const requirement = this.requirementText(row.id, evidence.requirementId);
      return `${requirementQuestion(requirement)}\n${evidence.answer}`;
    }
    return answersText(this.questions(row), answers) || COMMAND_TEXT[command];
  }

  private dispatch(turn: Turn, request: ChatRequest, message: TurnMessage): Promise<void> {
    if ('intent' in request) {
      return request.intent === 'edit' ? this.edit(turn, message) : this.question(turn, message);
    }
    switch (request.command) {
      case 'continue':
        return this.continuePipeline(turn);
      case 'proceed':
        return this.proceed(turn, request.answers, message);
      case 'generate':
        return this.generate(turn);
      case 'reassess':
        return this.reassess(turn);
      case 'ask_questions':
        return this.askQuestions(turn);
      case 'reanalyze':
        return this.reanalyze(turn, request.jobText ?? '');
      case 'add_evidence':
        return this.addEvidence(turn, request.evidence!, message);
    }
  }

  /** Runs a turn body: a stop marks the user's message, a failure posts an error bubble. */
  private async guarded(
    turn: Turn,
    userMessage: ChatMessage | null,
    body: () => Promise<void>
  ): Promise<void> {
    try {
      await requestSignal.run(turn.signal, body);
    } catch (err) {
      if (turn.signal.aborted || err instanceof ChatAbortedError) {
        if (userMessage) {
          chatRepo.updateMessageStatus(this.deps.db, userMessage.id, 'interrupted');
        }
        return;
      }
      const { message, retryable } = this.userError(err);
      this.post(turn, {
        role: 'assistant',
        text: '',
        status: 'error',
        cards: [{ kind: 'error', message, retryable }]
      });
    }
    this.done(turn);
  }

  /** The stages a new application runs before the chat is free: fit, questions, draft. */
  private async continuePipeline(turn: Turn): Promise<void> {
    const { applications, db } = this.deps;
    const id = turn.applicationId;
    let row = this.requireRow(id);
    const messages = chatRepo.listMessages(db, id);
    const hasCard = (kind: ChatCard['kind']) =>
      messages.some(({ cards }) => cards.some((card) => card.kind === kind));

    const analysis = requireJobAnalysis(row);
    if (!hasCard('job')) {
      // Applications made before the chat already have later stages: say so instead.
      const where = analysis.company ? ` na ${analysis.company}` : '';
      const storedFit = rowFit(row);
      const next = this.rowPlan(row)
        ? 'O rascunho desta candidatura está ao lado. Peça os ajustes que quiser.'
        : storedFit
          ? ''
          : 'Agora vou comparar com o seu Perfil mestre.';
      this.post(turn, {
        role: 'assistant',
        text: `Li a vaga de ${analysis.title || 'emprego'}${where}. ${next}`.trim(),
        cards: [{ kind: 'job', analysis }, ...(storedFit ? [fitCard(storedFit)] : [])]
      });
    }

    if (!rowFit(row)) {
      this.status(turn, 'assessing', 'Comparando a vaga com o seu Perfil mestre…');
      const detail = await applications.assessFit(id, turn.model);
      // The stage is already stored, so its card is posted even if the user stopped.
      const fit = detail.fitAssessment!;
      this.post(turn, { role: 'assistant', text: fitText(fit), cards: [fitCard(fit)] });
      this.check(turn);
      row = this.requireRow(id);
    }

    if (this.rowPlan(row)) return;

    let questions = applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson)?.questions;
    if (!questions) {
      this.status(turn, 'questions', 'Procurando o que vale perguntar a você…');
      const detail = await applications.generateEvidenceQuestions(id, turn.model);
      questions = detail.evidenceQuestions?.questions ?? [];
    }
    const open = questions.filter(({ answer }) => !answer.trim());
    if (open.length && !hasCard('questions')) {
      this.postQuestions(turn, open);
      return;
    }
    this.check(turn);
    await this.draft(turn);
  }

  private postQuestions(turn: Turn, questions: { id: string; question: string; why: string }[]) {
    const drafted = this.rowPlan(this.requireRow(turn.applicationId));
    this.post(turn, {
      role: 'assistant',
      text: drafted
        ? 'Encontrei algumas perguntas que ainda podem fortalecer o currículo. Responda as que quiser.'
        : 'Antes do rascunho, algumas perguntas que podem fortalecer o currículo. Responda as que quiser, ou siga sem responder.',
      cards: [
        {
          kind: 'questions',
          questions: questions.map(({ id, question, why }) => ({ id, question, why }))
        }
      ]
    });
  }

  /** Writes the first draft and checkpoints it. */
  private async draft(turn: Turn): Promise<void> {
    const { applications, db } = this.deps;
    const id = turn.applicationId;
    this.status(turn, 'drafting', 'Escrevendo o rascunho do currículo…');
    const basedOn = this.requireRow(id).tailoringPlanJson;
    const proposal = await applications.draftProposal(id, turn.model);
    this.check(turn);
    this.assertPlanUnchanged(id, basedOn);
    const { plan } = proposal;
    const changes = this.planChanges(id, basePlan(getFullProfile(db)), plan);
    this.storePlan(
      turn,
      plan,
      { origin: 'ai', label: 'Primeiro rascunho', changeCount: changes.length },
      (checkpoints) => ({
        role: 'assistant',
        text: draftText(changes),
        cards: [{ kind: 'changes', ...checkpoints, draft: true, changes, rejected: [] }]
      }),
      () => applications.saveProposal(id, proposal)
    );
  }

  private async generate(turn: Turn): Promise<void> {
    this.status(turn, 'generating', 'Gerando o Word e o PDF…');
    const result = await this.deps.applications.generate(turn.applicationId, {}, (event) => {
      if (event.stage !== 'completed' && event.stage !== 'error') {
        turn.emit({ type: 'status', stage: 'generating', message: event.message });
      }
    });
    const { application } = result;
    this.post(turn, {
      role: 'assistant',
      text: result.finalEvent.message,
      cards: [
        {
          kind: 'documents',
          hasDocx: Boolean(application.hasDocx),
          hasPdf: application.hasPdf,
          pageCount: application.pageCount,
          pdfExportError: application.pdfExportError ?? null
        }
      ]
    });
  }

  private async reassess(turn: Turn): Promise<void> {
    this.status(turn, 'assessing', 'Refazendo o diagnóstico…');
    const detail = await this.deps.applications.assessFit(turn.applicationId, turn.model);
    // Already stored, so its card is posted even if the user stopped.
    const fit = detail.fitAssessment!;
    this.post(turn, { role: 'assistant', text: fitText(fit), cards: [fitCard(fit)] });
  }

  private async askQuestions(turn: Turn): Promise<void> {
    const id = turn.applicationId;
    if (!rowFit(this.requireRow(id))) return this.continuePipeline(turn);
    this.status(turn, 'questions', 'Procurando o que vale perguntar a você…');
    const detail = await this.deps.applications.generateEvidenceQuestions(id, turn.model);
    const open = (detail.evidenceQuestions?.questions ?? []).filter(({ answer }) => !answer.trim());
    if (open.length) {
      this.postQuestions(turn, open);
      return;
    }
    this.post(turn, {
      role: 'assistant',
      text: 'Não encontrei mais perguntas úteis: o perfil já cobre o que a vaga pede ou o que falta não depende de você contar algo novo.'
    });
  }

  /**
   * Replaces the job text and redoes the analysis and the diagnosis. The résumé stays
   * as it is; without one, the pipeline goes on to new evidence questions.
   */
  private async reanalyze(turn: Turn, jobText: string): Promise<void> {
    const { applications } = this.deps;
    const id = turn.applicationId;
    this.status(turn, 'analyzing', 'Analisando o novo texto da vaga…');
    const detail = await applications.reanalyzeJob(id, jobText, turn.model, () =>
      this.status(turn, 'assessing', 'Comparando a vaga com o seu Perfil mestre…')
    );
    // Already stored, so the cards are posted even if the user stopped.
    const analysis = detail.jobAnalysis!;
    const fit = detail.fitAssessment!;
    const where = analysis.company ? ` na ${analysis.company}` : '';
    this.post(turn, {
      role: 'assistant',
      text: `Li o novo texto da vaga de ${analysis.title || 'emprego'}${where}.`,
      cards: [{ kind: 'job', analysis }]
    });
    const drafted = Boolean(detail.tailoringPlan);
    this.post(turn, {
      role: 'assistant',
      text: drafted
        ? `${fitText(fit)} O currículo não mudou. Se quiser, peça um ajuste para o novo texto da vaga.`
        : fitText(fit),
      cards: [fitCard(fit)]
    });
    if (drafted) return;

    this.status(turn, 'questions', 'Procurando o que vale perguntar a você…');
    const { evidenceQuestions } = await applications.generateEvidenceQuestions(id, turn.model);
    const open = (evidenceQuestions?.questions ?? []).filter(({ answer }) => !answer.trim());
    if (open.length) this.postQuestions(turn, open);
    else await this.draft(turn);
  }

  /** Stores the answers of the questions card, then writes the draft (or updates it). */
  private async proceed(turn: Turn, sent: ChatAnswer[], message: TurnMessage): Promise<void> {
    const cards = await this.saveAnswers(turn, sent);
    if (cards.length) {
      this.post(turn, {
        role: 'assistant',
        text: `${answersNoted(sent.length)} Se quiser, adicione:`,
        cards
      });
    }
    const row = this.requireRow(turn.applicationId);
    if (!this.rowPlan(row)) return this.draft(turn);
    const answers = answersText(this.questions(row), sent);
    if (!answers) {
      this.post(turn, {
        role: 'assistant',
        text: 'O rascunho já está pronto. Peça os ajustes que quiser.'
      });
      return;
    }
    // The answers go in the request itself: the model may only use the user's own words.
    const edit = await this.runEdit(turn, {
      ...message,
      text: `${USE_ANSWERS_INSTRUCTION}\n\n${answers}`
    });
    this.applyEdit(turn, edit, 'Respostas incluídas no currículo', []);
  }

  /**
   * An experience the diagnosis missed becomes an answer about that requirement. The
   * score stays: it only counts what the Master Profile proves.
   */
  private async addEvidence(
    turn: Turn,
    { requirementId, answer }: ChatEvidence,
    message: TurnMessage
  ): Promise<void> {
    const id = turn.applicationId;
    const question = this.deps.applications.declaredQuestion(id, requirementId);
    const answers = [{ questionId: question.id, answer }];
    if (this.rowPlan(this.requireRow(id))) return this.proceed(turn, answers, message);
    const cards = await this.saveAnswers(turn, answers);
    this.post(turn, {
      role: 'assistant',
      text: `${answersNoted(1)}${cards.length ? ' Se quiser, adicione:' : ''}`,
      cards
    });
  }

  /** The facts, the plan and the latest messages, for both chat model calls. */
  private turnContext(
    turn: Turn,
    { text, references, userMessageId }: TurnMessage
  ): ChatTurnContext {
    const { db } = this.deps;
    const row = this.requireRow(turn.applicationId);
    const messages = chatRepo.listMessages(db, turn.applicationId);
    const jobPosting = jobPostingMessage(messages);
    return {
      profile: getFullProfile(db),
      jobAnalysis: requireJobAnalysis(row),
      fit: rowFit(row),
      plan: this.rowPlan(row),
      questions: this.questions(row),
      conversation: messages
        .filter((message) => message.id !== userMessageId)
        .slice(-CHAT_HISTORY_WINDOW)
        .map((message) => conversationEntry(message, message === jobPosting)),
      references,
      message: text,
      size: sizeTarget(db, row),
      instructionSkills: rowInstructionSkills(row)
    };
  }

  private async runEdit(turn: Turn, message: TurnMessage): Promise<PlanEdit> {
    const basedOn = this.requireRow(turn.applicationId).tailoringPlanJson;
    const context = this.turnContext(turn, message);
    if (!context.plan) throw new HttpError(400, 'Ainda não há um rascunho do currículo.');
    this.status(turn, 'thinking', 'Ajustando o currículo…');
    const result = await this.deps.deepseek.chatEdit(
      { ...context, plan: context.plan },
      turn.model
    );
    this.check(turn);
    return { result, basedOn };
  }

  /** The AI worked on a copy: what changed in the meantime is never overwritten. */
  private assertPlanUnchanged(id: string, basedOn: string | null): void {
    if (this.requireRow(id).tailoringPlanJson !== basedOn) {
      throw new HttpError(409, PLAN_CHANGED_MESSAGE, { retryable: true });
    }
  }

  /** A résumé change the user typed. It may also answer a question or set the focus. */
  private async edit(turn: Turn, message: TurnMessage): Promise<void> {
    const edit = await this.runEdit(turn, message);
    const { result } = edit;
    // The model picked these answers: an id it made up is not the user's mistake.
    const asked = new Set(this.questions(this.requireRow(turn.applicationId)).map(({ id }) => id));
    const suggestions = await this.saveAnswers(
      turn,
      result.answers.filter(({ questionId }) => asked.has(questionId))
    );
    const fit = rowFit(this.requireRow(turn.applicationId));
    const known = new Set(fit?.requirements.map(({ id }) => id));
    const focus = Object.fromEntries(Object.entries(result.focus).filter(([id]) => known.has(id)));
    if (Object.keys(focus).length) {
      this.deps.applications.saveFitFocus(turn.applicationId, focus);
    }
    this.applyEdit(turn, edit, this.turnLabel(turn), suggestions);
  }

  /** A question: the reply is all it stores. A change asked here becomes a button. */
  private async question(turn: Turn, message: TurnMessage): Promise<void> {
    this.status(turn, 'thinking', 'Pensando…');
    const { reply, suggestedEdit } = await this.deps.deepseek.chatQuestion(
      this.turnContext(turn, message),
      turn.model
    );
    this.check(turn);
    this.post(turn, {
      role: 'assistant',
      text: reply,
      cards: suggestedEdit
        ? [
            {
              kind: 'edit_suggestion',
              instruction: suggestedEdit,
              references: message.references
            }
          ]
        : []
    });
  }

  /**
   * Stores evidence answers and polishes each into a Master Profile suggestion
   * card. Nothing reaches the profile here. A retry neither polishes an answer
   * again nor repeats a card the chat already shows.
   */
  private async saveAnswers(turn: Turn, answers: ChatAnswer[]): Promise<ChatCard[]> {
    if (!answers.length) return [];
    this.assertCurrentQuestions(turn.applicationId, answers);
    const byId = new Map(
      this.questions(this.requireRow(turn.applicationId)).map((question) => [question.id, question])
    );
    const suggestionKey = (questionId: string, text: string) => `${questionId}:${text}`;
    const shown = new Set(
      chatRepo
        .listMessages(this.deps.db, turn.applicationId)
        .flatMap(({ cards }) => cards)
        .flatMap((card) =>
          card.kind === 'profile_suggestion'
            ? [suggestionKey(card.questionId, card.suggestion.text)]
            : []
        )
    );
    this.status(turn, 'polishing', 'Transformando suas respostas em sugestões para o perfil…');
    const polished = await Promise.all(
      answers.map(async ({ questionId, answer }) => {
        const stored = byId.get(questionId)!;
        if (stored.answer === answer && stored.suggestion) {
          return { questionId, detail: this.deps.applications.getById(turn.applicationId) };
        }
        try {
          const detail = await this.deps.applications.polishEvidenceAnswer(
            turn.applicationId,
            questionId,
            { answer, ...turn.model }
          );
          return { questionId, detail };
        } catch (err) {
          this.check(turn);
          this.deps.logError?.(err);
          // The answer still counts for this application even without a suggestion.
          this.deps.applications.saveEvidenceAnswer(turn.applicationId, questionId, answer);
          return null;
        }
      })
    );
    this.check(turn);
    const unpolished = polished.filter((item) => !item).length;
    if (unpolished) {
      this.post(turn, {
        role: 'note',
        text:
          unpolished === 1
            ? 'A sua resposta foi guardada para este currículo, mas não consegui montar a sugestão para o Perfil mestre.'
            : `${unpolished} respostas foram guardadas para este currículo, mas não consegui montar as sugestões para o Perfil mestre.`
      });
    }
    return polished.flatMap((item) => {
      if (!item) return [];
      const question = item.detail.evidenceQuestions?.questions.find(
        ({ id }) => id === item.questionId
      );
      const suggestion = question?.suggestion;
      if (!question || !suggestion || suggestion.kind === 'none') return [];
      if (shown.has(suggestionKey(question.id, suggestion.text))) return [];
      return [
        {
          kind: 'profile_suggestion' as const,
          questionId: question.id,
          question: question.question,
          suggestion
        }
      ];
    });
  }

  private applyEdit(
    turn: Turn,
    { result, basedOn }: PlanEdit,
    label: string,
    suggestions: ChatCard[]
  ): void {
    if (result.action === 'answer') {
      this.post(turn, { role: 'assistant', text: result.reply, cards: suggestions });
      return;
    }
    const current = this.rowPlan(this.requireRow(turn.applicationId))!;
    const rejected = rejectedChanges(current, result.rejections);
    if (!result.plan) {
      const why = rejected.length
        ? ` Não apliquei: ${rejected.map(({ label, reason }) => `${label} (${reason})`).join('; ')}`
        : '';
      this.post(turn, {
        role: 'assistant',
        text: `${result.reply}${why}`,
        cards: suggestions
      });
      this.post(turn, { role: 'note', text: 'Nenhuma alteração foi aplicada ao currículo.' });
      return;
    }
    this.check(turn);
    this.assertPlanUnchanged(turn.applicationId, basedOn);
    this.commitPlan(turn, current, result.plan, {
      origin: 'ai',
      label,
      role: 'assistant',
      text: result.reply,
      rejected,
      extraCards: suggestions
    });
  }

  private turnLabel(turn: Turn): string {
    const last = chatRepo
      .recentMessages(this.deps.db, turn.applicationId, 4)
      .filter(({ role }) => role === 'user')
      .at(-1);
    return clip(last?.text.replace(/\s+/g, ' ').trim() ?? 'Alteração da IA', 58);
  }

  /** What the résumé shows differently. Plans older than the headline item get theirs first. */
  private planChanges(id: string, before: TailoringPlan, after: TailoringPlan): PlanChange[] {
    const profile = getFullProfile(this.deps.db);
    return diffPlans(
      withPlanHeadline(before, profile.basics),
      withPlanHeadline(after, profile.basics),
      profile,
      this.questions(this.requireRow(id))
    );
  }

  /** Stores a plan, its checkpoint and the message that announces it, all or nothing. */
  private storePlan(
    turn: Pick<Turn, 'applicationId' | 'emit'>,
    plan: TailoringPlan,
    checkpoint: Pick<NewCheckpoint, 'origin' | 'label' | 'changeCount'>,
    announce: (ids: { beforeCheckpointId: string | null; checkpointId: string }) => NewChatMessage,
    save: () => void = () => this.deps.applications.saveTailoringPlan(turn.applicationId, plan)
  ): ChatMessage {
    const { db } = this.deps;
    const id = turn.applicationId;
    const message = db.transaction(() => {
      const before = chatRepo.latestCheckpoint(db, id);
      save();
      const { id: checkpointId } = chatRepo.insertCheckpoint(db, id, { ...checkpoint, plan });
      const stored = chatRepo.insertMessage(
        db,
        id,
        announce({ beforeCheckpointId: before?.id ?? null, checkpointId })
      );
      chatRepo.linkCheckpointMessage(db, checkpointId, stored.id);
      return stored;
    });
    turn.emit({ type: 'message', message });
    return message;
  }

  /** Stores a new plan with a message that shows its changes. */
  private commitPlan(
    turn: Pick<Turn, 'applicationId' | 'emit'>,
    current: TailoringPlan,
    next: TailoringPlan,
    options: {
      origin: 'ai' | 'manual' | 'restore';
      label: string;
      role: 'assistant' | 'note';
      text: string;
      rejected?: RejectedChange[];
      leadingCards?: ChatCard[];
      extraCards?: ChatCard[];
    }
  ): ChatMessage {
    const changes = this.planChanges(turn.applicationId, current, next);
    return this.storePlan(
      turn,
      next,
      { origin: options.origin, label: options.label, changeCount: changes.length },
      (checkpoints) => ({
        role: options.role,
        text: options.text,
        cards: [
          ...(options.leadingCards ?? []),
          {
            kind: 'changes',
            ...checkpoints,
            draft: false,
            changes,
            rejected: options.rejected ?? []
          },
          ...(options.extraCards ?? [])
        ]
      })
    );
  }

  private mutationResult(id: string, messages: ChatMessage[]): ChatMutationResult {
    return {
      application: this.deps.applications.getById(id),
      messages,
      checkpoints: chatRepo.listCheckpoints(this.deps.db, id)
    };
  }

  /** Puts a checkpoint's plan back as a new checkpoint; later ones stay restorable. */
  restore(id: string, checkpointId: string): ChatMutationResult {
    const { db } = this.deps;
    this.requireRow(id);
    this.assertIdle(id);
    this.ensureInitialCheckpoint(id);
    const current = this.rowPlan(this.requireRow(id));
    const target = chatRepo.findCheckpoint(db, id, checkpointId);
    const plan = chatRepo.checkpointPlan(db, id, checkpointId);
    if (!target || !plan || !current) {
      throw new HttpError(404, 'Versão não encontrada.');
    }
    const messages: ChatMessage[] = [];
    const turn = { applicationId: id, emit: () => {} };
    const message = this.commitPlan(turn, current, plan, {
      origin: 'restore',
      label: `Restaurado: ${target.label}`,
      role: 'note',
      // The label may be the user's own sentence, already ending in punctuation.
      text: `Versão restaurada: ${target.label}${/[.!?…]$/.test(target.label) ? '' : '.'}`,
      leadingCards: [
        {
          kind: 'restore',
          restoredCheckpointId: target.id,
          label: target.label
        }
      ]
    });
    messages.push(message);
    return this.mutationResult(id, messages);
  }

  /**
   * Undoes changes of one message on top of the current plan, as a new checkpoint. Items
   * that changed again later stay as they are.
   */
  undo(id: string, { messageId, changeIndexes }: ChatUndoInput): ChatMutationResult {
    const { db } = this.deps;
    this.requireRow(id);
    this.assertIdle(id);
    this.ensureInitialCheckpoint(id);
    const profile = getFullProfile(db);
    const { basics } = profile;
    const messages = chatRepo.listMessages(db, id);
    const card = messages
      .find((message) => message.id === messageId)
      ?.cards.find((item) => item.kind === 'changes');
    if (!card) throw new HttpError(404, 'Alteração não encontrada.');

    // Nothing comes before the first draft: its changes go back to the Master Profile.
    const firstDraft = card.draft && !card.beforeCheckpointId;
    if (firstDraft && !changeIndexes) {
      throw new HttpError(400, 'Escolha quais alterações do primeiro rascunho você quer desfazer.');
    }
    const before = firstDraft
      ? basePlan(profile)
      : card.beforeCheckpointId && chatRepo.checkpointPlan(db, id, card.beforeCheckpointId);
    const after = chatRepo.checkpointPlan(db, id, card.checkpointId);
    const current = this.rowPlan(this.requireRow(id));
    if (!before || !after || !current) throw new HttpError(404, 'Versão não encontrada.');

    const undone = undoneChanges(messages).get(messageId);
    const wanted = card.changes.filter(
      (_change, index) => !undone?.has(index) && (changeIndexes?.includes(index) ?? true)
    );
    if (!wanted.length) throw new HttpError(409, 'Essas alterações já foram desfeitas.');
    const { plan, reverted, kept } = revertPlanChanges(
      withPlanHeadline(current, basics),
      withPlanHeadline(before, basics),
      withPlanHeadline(after, basics),
      wanted
    );
    if (!reverted.length) throw new HttpError(409, NOTHING_UNDONE_MESSAGE);

    const what =
      reverted.length === 1
        ? reverted[0]!.label
        : plural(reverted.length, 'alteração', 'alterações');
    const keptLabels = [...new Set(kept.map(({ label }) => label))];
    const stayed = keptLabels.length
      ? ` Ficou como está, porque mudou depois: ${listNames(keptLabels)}.`
      : '';
    const message = this.storePlan(
      { applicationId: id, emit: () => {} },
      plan,
      { origin: 'undo', label: `Desfeito: ${what}`, changeCount: reverted.length },
      ({ checkpointId }) => ({
        role: 'note',
        text: `Você desfez: ${what}.${stayed}`,
        cards: [
          {
            kind: 'undo',
            messageId,
            changeIndexes: reverted.map((change) => card.changes.indexOf(change)),
            kept: keptLabels,
            checkpointId
          }
        ]
      })
    );
    return this.mutationResult(id, [message]);
  }

  /** What changed from one stored version to another. */
  compare(id: string, from: string, to: string): ChatCompareResult {
    this.requireRow(id);
    const before = chatRepo.checkpointPlan(this.deps.db, id, from);
    const after = chatRepo.checkpointPlan(this.deps.db, id, to);
    if (!before || !after) throw new HttpError(404, 'Versão não encontrada.');
    return { changes: this.planChanges(id, before, after) };
  }

  /** A quick text fix from the preview, checkpointed like any other change. */
  manualEdit(id: string, input: ChatManualEditInput): ChatMutationResult {
    this.requireRow(id);
    this.assertIdle(id);
    this.ensureInitialCheckpoint(id);
    const stored = this.rowPlan(this.requireRow(id));
    if (!stored) throw new HttpError(400, 'Ainda não há um rascunho para editar.');
    // Plans saved before the headline item show the profile headline, editable here too.
    const profile = getFullProfile(this.deps.db);
    const current = withPlanHeadline(stored, profile.basics);
    const next = applyManualPlanEdit(current, input.itemId, input.text);
    if (!next) throw new HttpError(404, 'Item não encontrado no currículo.');
    const changes = this.planChanges(id, current, next);
    if (!changes.length) return this.mutationResult(id, []);
    const label = changes[0]!.label;
    const message = this.commitPlan({ applicationId: id, emit: () => {} }, current, next, {
      origin: 'manual',
      label: `Edição manual: ${label}`,
      role: 'note',
      text: `Você editou ${label}.`
    });
    return this.mutationResult(id, [message]);
  }

  /** Shows, hides or moves items without the AI, as one version. */
  manualItems(id: string, input: ChatManualItemsInput): ChatMutationResult {
    this.requireRow(id);
    this.assertIdle(id);
    this.ensureInitialCheckpoint(id);
    const stored = this.rowPlan(this.requireRow(id));
    if (!stored) throw new HttpError(400, 'Ainda não há um rascunho para editar.');
    const profile = getFullProfile(this.deps.db);
    const current = withPlanHeadline(stored, profile.basics);
    const next =
      'move' in input
        ? movePlanBullet(current, input.move.itemId, input.move.direction)
        : applyPlanVisibility(current, profile, input.visibility);
    if (!next) throw new HttpError(404, 'Item não encontrado no currículo.');
    const changes = this.planChanges(id, current, next);
    if (!changes.length) return this.mutationResult(id, []);
    const what = changes.length === 1 ? changes[0]!.label : plural(changes.length, 'item', 'itens');
    const message = this.commitPlan({ applicationId: id, emit: () => {} }, current, next, {
      origin: 'manual',
      label: 'move' in input ? `Ordem manual: ${what}` : `Seleção manual: ${what}`,
      role: 'note',
      text:
        'move' in input
          ? `Você mudou a ordem dos tópicos em ${what}.`
          : `Você escolheu o que aparece no currículo: ${what}.`
    });
    return this.mutationResult(id, [message]);
  }

  /** The user's priority for a requirement; the next draft or edit follows it. */
  setFocus(id: string, { requirementId, focus }: RequirementFocusInput): ApplicationDetail {
    this.requireRow(id);
    // A diagnosis running now would store its own copy over this choice.
    this.assertIdle(id);
    if (!rowFit(this.requireRow(id))?.requirements.some((item) => item.id === requirementId)) {
      throw new HttpError(404, 'Requisito não encontrado. Recarregue a página.');
    }
    return this.deps.applications.saveFitFocus(id, { [requirementId]: focus });
  }
}
