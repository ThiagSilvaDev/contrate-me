import type { ChatCard, ChatMessage } from '@contrate-me/shared';
import { clip } from './copy.js';

/** The chat history as the model reads it (in English, like the prompts). */

/** Longest text of an earlier message the model sees. */
const MAX_HISTORY_ENTRY_LENGTH = 1500;

/** Stands for the pasted job posting in the conversation: it is not the user's own words. */
const JOB_POSTING_MARKER = '[job posting sent by the user, see jobAnalysis]';

/** One line per card, so the model knows what the app showed in earlier turns. */
export function cardSummary(card: ChatCard): string {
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
export function jobPostingMessage([first, ...rest]: ChatMessage[]): ChatMessage | undefined {
  if (first?.role !== 'user') return undefined;
  const nextTurn = rest.findIndex(({ role }) => role === 'user');
  const replies = nextTurn === -1 ? rest : rest.slice(0, nextTurn);
  const read = replies.some(({ cards }) => cards.some(({ kind }) => kind === 'job'));
  return read ? first : undefined;
}

export function conversationEntry({ role, text, cards }: ChatMessage, isJobPosting: boolean) {
  const shown = isJobPosting ? JOB_POSTING_MARKER : text;
  return {
    role,
    text: clip(
      [shown, ...cards.map(cardSummary)].filter(Boolean).join(' '),
      MAX_HISTORY_ENTRY_LENGTH
    )
  };
}

/** The latest messages before the current one, as the model reads them. */
export function conversationHistory(
  messages: ChatMessage[],
  window: number,
  excludeId?: string
): { role: ChatMessage['role']; text: string }[] {
  const jobPosting = jobPostingMessage(messages);
  return messages
    .filter((message) => message.id !== excludeId)
    .slice(-window)
    .map((message) => conversationEntry(message, message === jobPosting));
}
