import type {
  ApplicationDetail,
  ChatCard,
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

/** The latest plan change shown in the chat, which the preview tints. */
export function latestChangesCard(messages: ChatMessage[]): ChangesCard | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const card = messages[i]!.cards.find((item): item is ChangesCard => item.kind === 'changes');
    if (card) return card;
  }
  return null;
}

export function changedItemIdsOf(card: ChangesCard | null): Set<string> {
  return new Set(card?.changes.map(({ itemId }) => itemId) ?? []);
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

const QUESTION_QUOTE_LIMIT = 60;

/** What "Responder" puts in the message box, so the AI knows which question is answered. */
export function questionAnswerPrefix(index: number, question: string): string {
  const text = question.trim();
  const quoted =
    text.length > QUESTION_QUOTE_LIMIT
      ? `${text.slice(0, QUESTION_QUOTE_LIMIT - 1).trimEnd()}…`
      : text;
  return `Sobre a pergunta ${index + 1} (“${quoted}”): `;
}

/** Word & PDF exist but no longer match the plan. */
export function documentsStale(application: ApplicationDetail | null): boolean {
  if (!application || !(application.hasDocx || application.hasPdf)) return false;
  return application.docxMatchesPlan === false || application.pdfMatchesPlan === false;
}

export type ChatPhase = 'new' | 'pipeline' | 'questions' | 'drafted';

/** Where the conversation is, to pick the placeholder and the suggestions. */
export function chatPhase(application: ApplicationDetail | null): ChatPhase {
  if (!application) return 'new';
  if (application.tailoringPlan) return 'drafted';
  if (application.fitAssessment && application.evidenceQuestions) return 'questions';
  return 'pipeline';
}

export function composerPlaceholder(phase: ChatPhase): string {
  switch (phase) {
    case 'new':
      return 'Cole o link ou o texto da vaga…';
    case 'questions':
      return 'Responda às perguntas ou diga “pode seguir”…';
    case 'pipeline':
      return 'Escreva uma mensagem…';
    case 'drafted':
      return 'Peça uma alteração no currículo ou pergunte algo sobre a vaga…';
  }
}

/** One-click prompts shown above the message box. */
export function suggestionChips(application: ApplicationDetail | null): string[] {
  const phase = chatPhase(application);
  if (phase === 'questions') return ['Pode seguir.'];
  if (phase !== 'drafted') return [];
  const missing =
    application?.fitAssessment?.requirements.filter(
      ({ priority, status, focus }) =>
        priority === 'required' && status !== 'supported' && focus !== 'ignore'
    ) ?? [];
  return [
    'Deixe o currículo em 1 página.',
    'Deixe o resumo mais direto.',
    ...(missing.length ? [`O que posso fazer sobre “${missing[0]!.text}”?`] : []),
    'Gere o Word e o PDF.'
  ];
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

const SCOPE_LABELS: Record<PlanChange['scope'], string> = {
  headline: 'Título',
  summary: 'Resumo',
  record: 'Experiência ou projeto',
  bullet: 'Bullet',
  skills: 'Habilidades',
  selection: 'Seleção',
  order: 'Ordem'
};

export function changeScopeLabel(change: PlanChange): string {
  return SCOPE_LABELS[change.scope];
}

export function pluralChanges(count: number): string {
  return count === 1 ? '1 alteração' : `${count} alterações`;
}

/** A pasted line that is only a link: sent as the job URL. */
export function isJobUrl(text: string): boolean {
  return /^https?:\/\/\S+$/i.test(text.trim());
}
