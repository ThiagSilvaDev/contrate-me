import {
  normalizeModelChoice,
  CHAT_HISTORY_WINDOW,
  applyManualPlanEdit,
  diffPlans,
  withPlanHeadline,
  type ApplicationDetail,
  type ChatCard,
  type ChatManualEditInput,
  type ChatMessage,
  type ChatMutationResult,
  type ChatStage,
  type ChatThread,
  type ChatTurnEvent,
  type ChatTurnInput,
  type FitAssessment,
  type ModelChoice,
  type PlanChange,
  type RejectedChange,
  type TailoringPlan
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import * as applicationRepo from '../repositories/application-repository.js';
import type { ApplicationRow } from '../repositories/application-repository.js';
import { requestSignal } from './ai/request-signal.js';
import * as chatRepo from '../repositories/chat-repository.js';
import type { NewChatMessage } from '../repositories/chat-repository.js';
import { getFullProfile } from '../repositories/profile-repository.js';
import {
  basePlan,
  type ChatTurnResult,
  type DeepSeekClientInterface,
  type RewriteRejection
} from './ai/index.js';
import {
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
const COMMAND_TEXT = { proceed: 'Pode seguir.', generate: 'Gerar Word & PDF.' } as const;

interface Turn {
  applicationId: string;
  model: ModelChoice;
  signal: AbortSignal;
  emit: ChatEmit;
}

function errorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'Erro inesperado. Tente de novo.';
}

function fitCard(fit: FitAssessment): ChatCard {
  const { reasoningContent: _reasoning, ...rest } = fit;
  return { kind: 'fit', fit: rest };
}

function fitText(fit: FitAssessment): string {
  const required = fit.requirements.filter(({ priority }) => priority === 'required');
  const missing = required.filter(({ status }) => status === 'missing').length;
  const score = `Seu perfil tem ${Math.round(fit.matchScore)}% de compatibilidade com a vaga.`;
  const gaps = missing
    ? ` Faltam evidências para ${missing} requisito(s) obrigatório(s).`
    : ' Os requisitos obrigatórios têm evidência no seu perfil.';
  return `${score}${gaps}${fit.strategySummary ? ` ${fit.strategySummary}` : ''}`;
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
      return `[${card.changes.length} plan change(s) applied${card.draft ? ' as the first draft' : ''}]`;
    case 'profile_suggestion':
      return `[Master Profile suggestion for ${card.questionId}]`;
    case 'documents':
      return '[Word and PDF generated]';
    case 'restore':
      return `[plan restored to: ${card.label}]`;
    case 'error':
      return `[error: ${card.message}]`;
  }
}

function conversationEntry(message: ChatMessage) {
  const cards = message.cards.map(cardSummary).join(' ');
  return { role: message.role, text: [message.text, cards].filter(Boolean).join(' ') };
}

function rejectionText(rejection: RewriteRejection): string {
  switch (rejection.reason) {
    case 'evidence':
      return 'Sem fonte válida no perfil.';
    case 'length':
      return `Mais longo que ${rejection.limit} caracteres.`;
    case 'number':
      return `Números sem fonte no perfil: ${rejection.values.join(', ')}.`;
    case 'term':
      return `Termos sem fonte no perfil: ${rejection.values.join(', ')}.`;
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
    ? `Pronto: escrevi o primeiro rascunho, com ${changes.length} ajuste(s) em relação ao seu Perfil mestre. Veja o currículo ao lado e me diga o que mudar.`
    : 'Pronto: o primeiro rascunho segue o seu Perfil mestre como está. Me diga o que mudar.';
}

/**
 * Runs the application chat. Each turn stores the user's message, picks what to
 * do (a pipeline stage, a command or the model's routed action), and stores the
 * assistant's answer with its cards. Every plan change adds a checkpoint.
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
    return {
      messages: chatRepo.listMessages(this.deps.db, id),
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
   * here stores nothing and is reported as an error event.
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
      created = await this.deps.applications.createAndAnalyze({
        jobUrl: isUrl ? text : '',
        rawJobText: isUrl ? '' : text,
        ...(input.model ? { model: input.model } : {}),
        ...(input.reasoning ? { reasoning: input.reasoning } : {})
      });
    } catch (err) {
      const code = err instanceof HttpError ? err.code : undefined;
      emit({ type: 'error', message: errorMessage(err), ...(code ? { code } : {}) });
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
      const userMessage = this.post(turn, { role: 'user', text });
      await this.guarded(turn, userMessage, () => this.continuePipeline(turn));
    } finally {
      this.active.delete(created.id);
    }
  }

  /** One turn on an existing application: a message, a command or a retry. */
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
    const command = input.command;
    const text = lastUser?.text ?? input.text;
    const references = lastUser?.references ?? input.references;
    let userMessage: ChatMessage | null = lastUser ?? null;
    if (!lastUser) {
      const shown = text || (command && command !== 'continue' ? COMMAND_TEXT[command] : '');
      if (shown) userMessage = this.post(turn, { role: 'user', text: shown, references });
    } else {
      chatRepo.updateMessageStatus(this.deps.db, lastUser.id, 'ok');
    }

    await this.guarded(turn, userMessage, async () => {
      if (command === 'generate') return this.generate(turn);
      if (command === 'proceed') return this.draft(turn);
      if (command === 'continue' || !text) return this.continuePipeline(turn);
      // The first message of an application that only has its job text is still the job.
      return this.converse(turn, text, references, userMessage?.id);
    });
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
      this.post(turn, {
        role: 'assistant',
        text: '',
        status: 'error',
        cards: [{ kind: 'error', message: errorMessage(err), retryable: true }]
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
        ? 'O rascunho desta candidatura está ao lado: me diga o que mudar.'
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
    this.post(turn, {
      role: 'assistant',
      text: 'Antes do rascunho, algumas perguntas que podem fortalecer o currículo. Responda o que quiser aqui no chat, ou diga “pode seguir”.',
      cards: [
        {
          kind: 'questions',
          questions: questions.map(({ id, question, why }) => ({ id, question, why }))
        }
      ]
    });
  }

  /** Writes the first draft (or a new one) and checkpoints it. */
  private async draft(turn: Turn, reply?: string): Promise<void> {
    const { applications, db } = this.deps;
    const id = turn.applicationId;
    this.status(turn, 'drafting', 'Escrevendo o rascunho do currículo…');
    const before = this.requireRow(id);
    const previousPlan = this.rowPlan(before);
    const beforeCheckpoint = chatRepo.latestCheckpoint(db, id);
    const detail = await applications.proposeTailoring(id, turn.model);
    if (turn.signal.aborted) {
      // The proposal is already stored: put the previous plan back.
      applicationRepo.updateById(db, id, {
        tailoringPlanJson: before.tailoringPlanJson,
        matchScore: before.matchScore,
        status: before.status,
        fitAssessmentJson: before.fitAssessmentJson,
        modelUsed: before.modelUsed,
        reasoningUsed: before.reasoningUsed
      });
      throw new ChatAbortedError();
    }
    const plan = detail.tailoringPlan!;
    const profile = getFullProfile(db);
    const reference = previousPlan ?? withPlanHeadline(basePlan(profile), profile.basics);
    const changes = diffPlans(reference, plan);
    const checkpoint = chatRepo.insertCheckpoint(db, id, {
      origin: 'ai',
      label: previousPlan ? 'Novo rascunho' : 'Primeiro rascunho',
      changeCount: changes.length,
      plan
    });
    const message = this.post(turn, {
      role: 'assistant',
      text: reply ?? draftText(changes),
      cards: [
        {
          kind: 'changes',
          beforeCheckpointId: beforeCheckpoint?.id ?? null,
          checkpointId: checkpoint.id,
          draft: !previousPlan,
          changes,
          rejected: []
        }
      ]
    });
    chatRepo.linkCheckpointMessage(db, checkpoint.id, message.id);
  }

  private async generate(turn: Turn, reply?: string): Promise<void> {
    this.status(turn, 'generating', 'Gerando o Word e o PDF…');
    const result = await this.deps.applications.generate(turn.applicationId, {}, (event) => {
      if (event.stage !== 'completed' && event.stage !== 'error') {
        turn.emit({ type: 'status', stage: 'generating', message: event.message });
      }
    });
    const { application } = result;
    this.post(turn, {
      role: 'assistant',
      text: reply ?? result.finalEvent.message,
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

  /** A free-text message: the model routes it and the app carries out the action. */
  private async converse(
    turn: Turn,
    text: string,
    references: ChatMessage['references'],
    userMessageId?: string
  ): Promise<void> {
    const { applications, db, deepseek } = this.deps;
    const id = turn.applicationId;
    const row = this.requireRow(id);
    const jobAnalysis = requireJobAnalysis(row);
    const plan = this.rowPlan(row);
    const questions =
      applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson)?.questions ?? [];
    const conversation = chatRepo
      .recentMessages(db, id, CHAT_HISTORY_WINDOW + 1)
      .filter((message) => message.id !== userMessageId)
      .slice(-CHAT_HISTORY_WINDOW)
      .map(conversationEntry);

    this.status(turn, 'thinking', 'Pensando…');
    const result = await deepseek.chatTurn(
      {
        profile: getFullProfile(db),
        jobAnalysis,
        fit: rowFit(row),
        plan,
        questions,
        conversation,
        references,
        message: text,
        size: sizeTarget(db, row),
        instructionSkills: rowInstructionSkills(row)
      },
      turn.model
    );
    this.check(turn);

    const suggestions = await this.saveAnswers(turn, result, questions);
    const fit = rowFit(this.requireRow(id));
    if (fit && Object.keys(result.focus).length) {
      const known = new Set(fit.requirements.map(({ id: requirementId }) => requirementId));
      const focus = Object.fromEntries(
        Object.entries(result.focus).filter(([requirementId]) => known.has(requirementId))
      );
      if (Object.keys(focus).length) applications.saveFitFocus(id, focus);
    }

    switch (result.action) {
      case 'answer':
        this.post(turn, { role: 'assistant', text: result.reply, cards: suggestions });
        return;
      case 'edit':
        return this.applyEdit(turn, result, plan!, suggestions);
      default:
        // The reply announces the action; its result arrives as its own message.
        this.post(turn, { role: 'assistant', text: result.reply, cards: suggestions });
    }
    if (result.action === 'draft') return this.draft(turn);
    if (result.action === 'generate') {
      if (!this.rowPlan(this.requireRow(id))) return this.draft(turn);
      return this.generate(turn);
    }
    if (result.action === 'reassess') {
      this.status(turn, 'assessing', 'Refazendo o diagnóstico…');
      const detail = await applications.assessFit(id, turn.model);
      this.check(turn);
      const assessed = detail.fitAssessment!;
      this.post(turn, { role: 'note', text: fitText(assessed), cards: [fitCard(assessed)] });
      return;
    }
    if (result.action === 'ask_questions') {
      if (!fit) return this.continuePipeline(turn);
      this.status(turn, 'questions', 'Procurando o que vale perguntar a você…');
      const detail = await applications.generateEvidenceQuestions(id, turn.model);
      this.check(turn);
      const open = (detail.evidenceQuestions?.questions ?? []).filter(
        ({ answer }) => !answer.trim()
      );
      if (open.length) this.postQuestions(turn, open);
      else {
        this.post(turn, {
          role: 'note',
          text: 'Não encontrei mais perguntas úteis: o perfil já cobre o que a vaga pede ou o que falta não depende de você contar algo novo.'
        });
      }
    }
  }

  /**
   * Stores the answers the model picked out of the message and polishes each
   * into a Master Profile suggestion card. Nothing reaches the profile here.
   */
  private async saveAnswers(
    turn: Turn,
    result: ChatTurnResult,
    questions: { id: string; question: string }[]
  ): Promise<ChatCard[]> {
    const byId = new Map(questions.map((question) => [question.id, question]));
    const answers = result.answers.filter(({ questionId }) => byId.has(questionId));
    if (!answers.length) return [];
    this.status(turn, 'polishing', 'Transformando suas respostas em sugestões para o perfil…');
    const polished = await Promise.all(
      answers.map(async ({ questionId, answer }) => {
        try {
          const detail = await this.deps.applications.polishEvidenceAnswer(
            turn.applicationId,
            questionId,
            { answer, ...turn.model }
          );
          return { questionId, detail };
        } catch {
          this.check(turn);
          // The answer still counts for this application even without a suggestion.
          this.deps.applications.saveEvidenceAnswer(turn.applicationId, questionId, answer);
          return null;
        }
      })
    );
    this.check(turn);
    return polished.flatMap((item) => {
      if (!item) return [];
      const question = item.detail.evidenceQuestions?.questions.find(
        ({ id }) => id === item.questionId
      );
      const suggestion = question?.suggestion;
      if (!question || !suggestion || suggestion.kind === 'none') return [];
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
    result: ChatTurnResult,
    current: TailoringPlan,
    suggestions: ChatCard[]
  ): void {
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
    this.commitPlan(turn, current, result.plan, {
      origin: 'ai',
      label: this.turnLabel(turn),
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
    const text = last?.text.replace(/\s+/g, ' ').trim() ?? 'Alteração da IA';
    return text.length > 60 ? `${text.slice(0, 57)}…` : text;
  }

  /** Stores a new plan, its checkpoint and the message that shows the changes. */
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
    const { db, applications } = this.deps;
    const id = turn.applicationId;
    const beforeCheckpoint = chatRepo.latestCheckpoint(db, id);
    applications.saveTailoringPlan(id, next);
    const changes = diffPlans(current, next);
    const checkpoint = chatRepo.insertCheckpoint(db, id, {
      origin: options.origin,
      label: options.label,
      changeCount: changes.length,
      plan: next
    });
    const message = this.post(turn, {
      role: options.role,
      text: options.text,
      cards: [
        ...(options.leadingCards ?? []),
        {
          kind: 'changes',
          beforeCheckpointId: beforeCheckpoint?.id ?? null,
          checkpointId: checkpoint.id,
          draft: false,
          changes,
          rejected: options.rejected ?? []
        },
        ...(options.extraCards ?? [])
      ]
    });
    chatRepo.linkCheckpointMessage(db, checkpoint.id, message.id);
    return message;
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

  /** A quick text fix from the preview, checkpointed like any other change. */
  manualEdit(id: string, input: ChatManualEditInput): ChatMutationResult {
    this.requireRow(id);
    this.assertIdle(id);
    this.ensureInitialCheckpoint(id);
    const stored = this.rowPlan(this.requireRow(id));
    if (!stored) throw new HttpError(400, 'Ainda não há um rascunho para editar.');
    // Plans saved before the headline item show the profile headline, editable here too.
    const current = withPlanHeadline(stored, getFullProfile(this.deps.db).basics);
    const next = applyManualPlanEdit(current, input.itemId, input.text);
    if (!next) throw new HttpError(404, 'Item não encontrado no currículo.');
    const changes = diffPlans(current, next);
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
}
