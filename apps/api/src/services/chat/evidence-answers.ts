import type { ChatAnswer, ChatCard, EvidenceQuestion } from '@contrate-me/shared';
import { HttpError } from '../../lib/http-error.js';
import { mapWithLimit } from '../../lib/map-limit.js';
import * as chatRepo from '../../repositories/chat-repository.js';
import { STALE_QUESTIONS_MESSAGE, STATUS, unpolishedNote } from './copy.js';
import type { ChatTurn } from './turn.js';

/** Answers polished at the same time; more would only queue at the provider's rate limit. */
const POLISH_CONCURRENCY = 3;

/** Answers to questions that were replaced are refused, not dropped in silence. */
export function assertCurrentQuestions(questions: EvidenceQuestion[], answers: ChatAnswer[]): void {
  const known = new Set(questions.map((question) => question.id));
  if (answers.some(({ questionId }) => !known.has(questionId))) {
    throw new HttpError(409, STALE_QUESTIONS_MESSAGE);
  }
}

/**
 * Stores evidence answers and polishes each into a Master Profile suggestion
 * card. Nothing reaches the profile here. A retry neither polishes an answer
 * again nor repeats a card the chat already shows.
 */
export async function saveAnswers(turn: ChatTurn, answers: ChatAnswer[]): Promise<ChatCard[]> {
  if (!answers.length) return [];
  const { applications, db, logError } = turn.deps;
  const id = turn.applicationId;
  const questions = await turn.questions();
  assertCurrentQuestions(questions, answers);
  const byId = new Map(questions.map((question) => [question.id, question]));
  const suggestionKey = (questionId: string, text: string) => `${questionId}:${text}`;
  const shown = new Set(
    (await chatRepo.listMessages(db, id))
      .flatMap(({ cards }) => cards)
      .flatMap((card) =>
        card.kind === 'profile_suggestion'
          ? [suggestionKey(card.questionId, card.suggestion.text)]
          : []
      )
  );
  turn.status('polishing', STATUS.polishing);
  const polished = await mapWithLimit(
    answers,
    POLISH_CONCURRENCY,
    async ({ questionId, answer }) => {
      const stored = byId.get(questionId)!;
      if (stored.answer === answer && stored.suggestion) {
        return { questionId, detail: await applications.getById(id) };
      }
      try {
        const detail = await applications.polishEvidenceAnswer(id, questionId, {
          answer,
          ...turn.model
        });
        return { questionId, detail };
      } catch (err) {
        turn.check();
        logError?.(err);
        // The answer still counts for this application even without a suggestion.
        await applications.saveEvidenceAnswer(id, questionId, answer);
        return null;
      }
    }
  );
  turn.check();
  const unpolished = polished.filter((item) => !item).length;
  if (unpolished) await turn.post({ role: 'note', text: unpolishedNote(unpolished) });
  return polished.flatMap((item) => {
    if (!item) return [];
    const question = item.detail.evidenceQuestions?.questions.find(
      ({ id: questionId }) => questionId === item.questionId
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
