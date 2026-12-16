import { normalizeLookupKey, undoneChanges } from '@contrate-me/shared';
import type {
  ApplicationDetail,
  ChatCard,
  ChatIntent,
  ChatMessage,
  ChatStage,
  PlanChange
} from '@contrate-me/shared';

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

const ASK: ChatAction = { id: 'question', label: 'Fazer uma pergunta' };

/**
 * The buttons under the conversation. While the questions card takes answers, its
 * own button moves the conversation on; a new chat has the job field instead.
 */
export function chatActions(
  application: ApplicationDetail | null,
  questionsOpen: boolean
): ChatAction[] {
  switch (chatPhase(application)) {
    case 'new':
      return [];
    case 'pipeline':
      return [{ id: 'continue', label: 'Continuar', primary: true }];
    case 'questions':
      return questionsOpen
        ? [ASK]
        : [{ id: 'write_draft', label: 'Escrever o rascunho', primary: true }, ASK];
    case 'drafted':
      return [
        { id: 'generate', label: 'Gerar Word e PDF', primary: true },
        { id: 'one_page', label: 'Deixar em 1 página' },
        { id: 'edit', label: 'Pedir um ajuste' },
        ASK
      ];
  }
}

/** Exporting runs on this computer; everything else calls the AI. */
export function needsAi(action: ChatActionId): boolean {
  return action !== 'generate';
}

/** What the text field is open for. Text is only typed for one of these. */
export type TextMode = 'job' | ChatIntent;

export const TEXT_MODES: Record<TextMode, { title: string; placeholder: string }> = {
  job: { title: 'Vaga', placeholder: 'Cole o link ou o texto da vaga…' },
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

/** Ids of the card's questions already answered. Ids repeat in a new round, texts do not. */
export function answeredQuestionIds(
  card: QuestionsCard,
  application: ApplicationDetail | null
): Set<string> {
  const stored = new Map(
    application?.evidenceQuestions?.questions.map((question) => [question.id, question]) ?? []
  );
  return new Set(
    card.questions
      .filter(({ id, question }) => {
        const match = stored.get(id);
        return sameQuestion(match?.question, question) && Boolean(match?.answer.trim());
      })
      .map(({ id }) => id)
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
    const answered = answeredQuestionIds(card, application).size;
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
  reading: 'Lendo a vaga…',
  analyzing: 'Analisando a vaga…',
  assessing: 'Comparando com o seu perfil…',
  questions: 'Preparando perguntas…',
  drafting: 'Escrevendo o rascunho…',
  thinking: 'Pensando…',
  polishing: 'Preparando sugestões…',
  generating: 'Gerando Word e PDF…'
};

/** The way from a job to a draft, shown while it runs. */
export const PIPELINE_STEPS = ['Vaga', 'Aderência', 'Perguntas', 'Rascunho'] as const;

const STAGE_STEP: Partial<Record<ChatStage, number>> = {
  reading: 0,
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

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function pluralChanges(count: number): string {
  return plural(count, 'alteração', 'alterações');
}

/** A pasted line that is only a link: sent as the job URL. */
export function isJobUrl(text: string): boolean {
  return /^https?:\/\/\S+$/i.test(text.trim());
}
