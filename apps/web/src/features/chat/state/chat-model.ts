import {
  applicationPhase,
  HIDDEN,
  nextActions,
  normalizeLookupKey,
  undoneChanges
} from '@vitfolio/shared';
import type {
  ApplicationDetail,
  ChatCheckpoint,
  ChatCard,
  ChatIntent,
  ChatMessage,
  ChatStage,
  PlanChange
} from '@vitfolio/shared';
import { formatDayLongMonth, formatTime } from '$lib/format.js';
import { trackingNote } from '../../applications/tracking/next-actions.js';

/** Adds a streamed message, or replaces it when the same id arrives again. */
export function upsertMessage(messages: ChatMessage[], message: ChatMessage): ChatMessage[] {
  const index = messages.findIndex(({ id }) => id === message.id);
  if (index < 0) return [...messages, message];
  return messages.map((item, i) => (i === index ? message : item));
}

type ChangesCard = Extract<ChatCard, { kind: 'changes' }>;

/** The latest plan change shown in the chat, without what was undone, for the preview to tint. */
export function latestChangesCard(messages: ChatMessage[]): ChangesCard | null {
  const undone = undoneChanges(messages);
  for (let i = messages.length - 1; i >= 0; i--) {
    const { id, cards } = messages[i]!;
    const card = cards.find((item): item is ChangesCard => item.kind === 'changes');
    if (card) {
      const gone = undone.get(id);
      return gone ? { ...card, changes: card.changes.filter((_, at) => !gone.has(at)) } : card;
    }
  }
  return null;
}

/**
 * Items the preview tints. The first draft is compared with the whole profile, so
 * almost everything in it changed: tinting it would only leave marks that never go.
 */
export function changedItemIdsOf(card: ChangesCard | null): Set<string> {
  return new Set(card && !card.draft ? card.changes.map(({ itemId }) => itemId) : []);
}

/** The newest message with a documents card: only it offers to generate again. */
export function latestDocumentsMessageId(messages: ChatMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.cards.some(({ kind }) => kind === 'documents')) return messages[i]!.id;
  }
  return null;
}

/**
 * Consecutive AI messages read as one reply. Maps the last message of each reply
 * to the reply's whole text, which is what its copy button copies.
 */
export function replyTexts(messages: ChatMessage[]): Map<string, string> {
  const replies = new Map<string, string>();
  let texts: string[] = [];
  messages.forEach((message, index) => {
    if (message.role !== 'assistant') return;
    if (message.text) texts.push(message.text);
    if (messages[index + 1]?.role === 'assistant') return;
    if (texts.length) replies.set(message.id, texts.join('\n\n'));
    texts = [];
  });
  return replies;
}

const LONG_TEXT_CHARS = 600;
const LONG_TEXT_LINES = 8;

/** Sent messages longer than this (a pasted job, usually) start collapsed. */
export function isLongText(text: string): boolean {
  return text.length > LONG_TEXT_CHARS || text.split('\n').length > LONG_TEXT_LINES;
}

/** Word & PDF exist but no longer match the plan. */
export function documentsStale(application: ApplicationDetail | null): boolean {
  if (!application || !(application.hasDocx || application.hasPdf)) return false;
  return application.docxMatchesPlan === false || application.pdfMatchesPlan === false;
}

export type ChatPhase = 'new' | 'pipeline' | 'questions' | 'drafted';

/** Where the conversation is, to pick what the user can do next. */
export function chatPhase(application: ApplicationDetail | null): ChatPhase {
  if (!application) return 'new';
  if (application.tailoringPlan) return 'drafted';
  if (application.fitAssessment && application.evidenceQuestions) return 'questions';
  return 'pipeline';
}

export type ChatActionId =
  | 'continue'
  | 'write_draft'
  | 'generate'
  | 'download'
  | 'mark_sent'
  | 'interview'
  | 'follow_up'
  | 'update_status'
  | 'one_page'
  | 'edit'
  | 'question';

export interface ChatAction {
  id: ChatActionId;
  label: string;
  primary?: boolean;
}

/** What "Deixar em 1 página" asks for, shown as the user's message. */
export const ONE_PAGE_INSTRUCTION = 'Deixe o currículo em 1 página.';
/** What "Preparar entrevista" asks, shown as the user's message. */
export const INTERVIEW_QUESTION =
  'Como me preparar para a entrevista desta vaga? O que podem perguntar sobre a minha experiência?';

/** What the actions depend on besides the application. */
export interface ChatActionContext {
  now?: Date;
  /** The newest questions card takes answers, and its own button moves the conversation on. */
  questionsOpen: boolean;
  /** Pages of the résumé as it is: the real count, or the one estimated from the draft. */
  pages: number | null;
  /** The files were downloaded in this visit, so the next step is to send them. */
  downloaded: boolean;
  /** "Preparar entrevista" was already answered in this conversation. */
  interviewPrepared: boolean;
}

const ASK: ChatAction = { id: 'question', label: 'Fazer uma pergunta' };

/** The buttons under the conversation; a new chat has the job field instead. */
export function chatActions(
  application: ApplicationDetail | null,
  context: ChatActionContext
): ChatAction[] {
  switch (chatPhase(application)) {
    case 'new':
      return [];
    case 'pipeline':
      return [{ id: 'continue', label: 'Continuar', primary: true }];
    case 'questions':
      return context.questionsOpen
        ? [ASK]
        : [{ id: 'write_draft', label: 'Escrever o rascunho', primary: true }, ASK];
    case 'drafted':
      return draftedActions(application!, context);
  }
}

/** With files that match the résumé the next step is to use them, not to make them again. */
function draftedActions(application: ApplicationDetail, context: ChatActionContext): ChatAction[] {
  const { hasPdf, hasDocx } = application;
  const hasFiles = hasPdf || Boolean(hasDocx);
  const edit: ChatAction = { id: 'edit', label: 'Pedir um ajuste' };
  const phase = applicationPhase(application);
  if (phase !== 'preparation') {
    return [
      ...(phase === 'tracking' ? trackingActions(application, context) : []),
      ...(documentsStale(application) ? [GENERATE_AGAIN] : []),
      ...(hasFiles ? [{ id: 'download' as const, label: downloadLabel(application) }] : []),
      edit,
      ASK
    ];
  }
  const onePage: ChatAction[] =
    context.pages === 1 ? [] : [{ id: 'one_page', label: 'Deixar em 1 página' }];
  if (!hasFiles || documentsStale(application)) {
    const generate: ChatAction = hasFiles
      ? GENERATE_AGAIN
      : { id: 'generate', label: 'Gerar Word e PDF' };
    return [{ ...generate, primary: true }, ...onePage, edit, ASK];
  }
  const { downloaded } = context;
  return [
    { id: 'download', label: downloadLabel(application), primary: !downloaded },
    { id: 'mark_sent', label: 'Marcar como enviada', primary: downloaded },
    ...onePage,
    edit,
    ASK
  ];
}

const GENERATE_AGAIN: ChatAction = { id: 'generate', label: 'Gerar de novo' };
const downloadLabel = ({ hasPdf }: ApplicationDetail) => (hasPdf ? 'Baixar PDF' : 'Baixar Word');

/** Once it is sent, the conversation is about the company's answer. */
function trackingActions(
  application: ApplicationDetail,
  { now = new Date(), interviewPrepared }: ChatActionContext
): ChatAction[] {
  const due = nextActions([application], now)[0]?.kind;
  const update: ChatAction = { id: 'update_status', label: 'Atualizar situação' };
  if (due === 'follow-up') {
    return [{ id: 'follow_up', label: 'Pedir retorno', primary: true }, update];
  }
  if (due === 'interview') {
    const prepare: ChatAction = { id: 'interview', label: 'Preparar entrevista' };
    return interviewPrepared
      ? [{ ...update, primary: true }, prepare]
      : [{ ...prepare, primary: true }, update];
  }
  return [{ ...update, primary: true }];
}

/** Why the main action is the next step, once the résumé leaves the app. */
export function chatNote(
  application: ApplicationDetail | null,
  downloaded: boolean,
  now = new Date()
): string | null {
  if (!application) return null;
  const next = nextActions([application], now)[0];
  if (next?.kind !== 'submit') return trackingNote(application, now);
  // Ready since another day: it may have been sent without telling the app.
  return !documentsStale(application) && (downloaded || next.days > 0)
    ? 'Já enviou o currículo? Marque como enviada para acompanhar a resposta.'
    : null;
}

/** Files and tracking stay out of the AI; everything else calls it. */
export function needsAi(action: ChatActionId): boolean {
  return !['generate', 'download', 'mark_sent', 'follow_up', 'update_status'].includes(action);
}

/** What the text field is open for. Text is only typed for one of these. */
export type TextMode = 'job' | ChatIntent;

export const TEXT_MODES: Record<TextMode, { title: string; placeholder: string }> = {
  job: { title: 'Vaga', placeholder: 'Cole o texto da vaga…' },
  edit: {
    title: 'Pedir um ajuste',
    placeholder: 'O que mudar no currículo? Ex.: destaque a migração para a nuvem…'
  },
  question: {
    title: 'Fazer uma pergunta',
    placeholder: 'Pergunte sobre a vaga, o currículo ou a entrevista…'
  }
};

type QuestionsCard = Extract<ChatCard, { kind: 'questions' }>;

/** Rounds keep the id of a question they repeat, even with small changes in its wording. */
export function sameQuestion(a: string | undefined, b: string): boolean {
  return a !== undefined && normalizeLookupKey(a) === normalizeLookupKey(b);
}

/** The stored answers of the card's questions. Ids repeat in a new round, texts do not. */
export function storedAnswers(
  card: QuestionsCard,
  application: ApplicationDetail | null
): Map<string, string> {
  const stored = new Map(
    application?.evidenceQuestions?.questions.map((question) => [question.id, question]) ?? []
  );
  return new Map(
    card.questions.flatMap(({ id, question }): [string, string][] => {
      const match = stored.get(id);
      const answer = match?.answer.trim();
      return answer && sameQuestion(match?.question, question) ? [[id, answer]] : [];
    })
  );
}

/**
 * The message whose questions take answers now: the newest questions card. Before
 * the draft, while one is still open. After it, only a round asked since the draft
 * and not answered yet, so skipped questions do not stay open in the history.
 */
export function openQuestionsMessageId(
  messages: ChatMessage[],
  application: ApplicationDetail | null
): string | null {
  const phase = chatPhase(application);
  if (phase !== 'questions' && phase !== 'drafted') return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const { id, cards } = messages[i]!;
    if (phase === 'drafted' && cards.some((card) => card.kind === 'changes' && card.draft)) {
      return null;
    }
    const card = cards.find((item): item is QuestionsCard => item.kind === 'questions');
    if (!card) continue;
    // A round replaced since then reuses its ids for other questions.
    const current = new Map(
      application?.evidenceQuestions?.questions.map(({ id, question }) => [id, question]) ?? []
    );
    if (card.questions.some((item) => !sameQuestion(current.get(item.id), item.question))) {
      return null;
    }
    const answered = storedAnswers(card, application).size;
    const open = phase === 'drafted' ? answered === 0 : answered < card.questions.length;
    return open ? id : null;
  }
  return null;
}

/** Whether the edit offered by a message was sent and neither stopped nor failed. */
export function suggestionApplied(
  messages: ChatMessage[],
  messageId: string,
  instruction: string
): boolean {
  const index = messages.findIndex(({ id }) => id === messageId);
  return messages.some(
    ({ role, text, status }, i) =>
      i > index &&
      role === 'user' &&
      text === instruction &&
      status === 'ok' &&
      messages[i + 1]?.status !== 'error'
  );
}

export const STAGE_FALLBACK: Record<ChatStage, string> = {
  analyzing: 'Analisando a vaga…',
  assessing: 'Comparando com o seu perfil…',
  questions: 'Preparando perguntas…',
  drafting: 'Escrevendo o rascunho…',
  thinking: 'Pensando…',
  polishing: 'Preparando sugestões…',
  generating: 'Gerando Word e PDF…',
  budget_warning: 'Atenção: você está perto do orçamento mensal de IA.'
};

/** The way from a job to a draft, shown while it runs. */
export const PIPELINE_STEPS = ['Vaga', 'Aderência', 'Perguntas', 'Rascunho'] as const;

const STAGE_STEP: Partial<Record<ChatStage, number>> = {
  analyzing: 0,
  assessing: 1,
  questions: 2,
  polishing: 3,
  drafting: 3
};

/** Which step of the way a stage is, or null once there is a draft: later turns are one step. */
export function pipelineStep(stage: ChatStage, phase: ChatPhase): number | null {
  return phase === 'drafted' ? null : (STAGE_STEP[stage] ?? null);
}

const SCOPE_LABELS: Record<PlanChange['scope'], string> = {
  headline: 'Título',
  summary: 'Resumo',
  record: 'Experiência ou projeto',
  bullet: 'Tópico',
  skills: 'Habilidades',
  selection: 'Seleção',
  order: 'Ordem'
};

export function changeScopeLabel(change: PlanChange): string {
  return SCOPE_LABELS[change.scope];
}

/** What a long list of changes is made of, so it can be judged without opening it. */
export function changesSummary(changes: PlanChange[]): string {
  const counts = { hidden: 0, texts: 0, order: 0, lists: 0 };
  for (const { scope, after } of changes) {
    if (after === HIDDEN || (scope === 'record' && after === 'Oculta')) counts.hidden++;
    else if (scope === 'order') counts.order++;
    else if (scope === 'skills' || scope === 'selection') counts.lists++;
    else counts.texts++;
  }
  return [
    counts.texts && plural(counts.texts, 'texto', 'textos'),
    counts.lists && plural(counts.lists, 'lista', 'listas'),
    counts.order && plural(counts.order, 'mudança de ordem', 'mudanças de ordem'),
    counts.hidden && plural(counts.hidden, 'item oculto', 'itens ocultos')
  ]
    .filter(Boolean)
    .join(' · ');
}

const TIME_GAP_MS = 30 * 60_000;

/** When a message came, shown only where the conversation starts or picks up again. */
export function timeDivider(
  previous: Pick<ChatMessage, 'createdAt'> | undefined,
  message: Pick<ChatMessage, 'createdAt'>,
  now = new Date()
): string | null {
  const at = new Date(message.createdAt);
  if (previous && at.getTime() - new Date(previous.createdAt).getTime() < TIME_GAP_MS) return null;
  const time = formatTime(at);
  if (at.toDateString() === now.toDateString()) return `Hoje, ${time}`;
  const day = formatDayLongMonth(at, { withYear: at.getFullYear() !== now.getFullYear() });
  return `${day}, ${time}`;
}

/** The version "Refazer" goes back to: the one before an undo, while nothing came after it. */
export function redoTarget(message: ChatMessage, checkpoints: ChatCheckpoint[]): string | null {
  const undo = message.cards.find((card) => card.kind === 'undo');
  if (!undo?.checkpointId || checkpoints.at(-1)?.id !== undo.checkpointId) return null;
  return checkpoints.at(-2)?.id ?? null;
}

/** The edit that makes the résumé follow the requirement priorities. */
export function prioritiesInstruction(application: ApplicationDetail): string {
  const named = (focus: string) =>
    (application.fitAssessment?.requirements ?? [])
      .filter((item) => item.focus === focus)
      .map(({ text }) => text)
      .join('; ');
  const [highlight, ignore] = [named('highlight'), named('ignore')];
  return [
    'Ajuste o currículo às minhas prioridades para os requisitos.',
    highlight && `Destaque: ${highlight}.`,
    ignore && `Deixe de lado: ${ignore}.`,
    !highlight && !ignore && 'Trate todos conforme a relevância para a vaga.'
  ]
    .filter(Boolean)
    .join(' ');
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function pluralChanges(count: number): string {
  return plural(count, 'alteração', 'alterações');
}
