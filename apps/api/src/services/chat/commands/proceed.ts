import type { ChatAnswer, ChatEvidence } from '@contrate-me/shared';
import {
  ADD_SUGGESTIONS_PROMPT,
  answersNoted,
  answersText,
  DRAFT_READY_MESSAGE,
  USE_ANSWERS_INSTRUCTION
} from '../copy.js';
import { saveAnswers } from '../evidence-answers.js';
import type { ChatTurn, TurnMessage } from '../turn.js';
import { applyEdit, runEdit } from './edit.js';
import { draft } from './pipeline.js';

/** Stores the answers of the questions card, then writes the draft (or updates it). */
export async function proceed(
  turn: ChatTurn,
  sent: ChatAnswer[],
  message: TurnMessage
): Promise<void> {
  const cards = await saveAnswers(turn, sent);
  if (cards.length) {
    await turn.post({
      role: 'assistant',
      text: `${answersNoted(sent.length)} ${ADD_SUGGESTIONS_PROMPT}`,
      cards
    });
  }
  if (!(await turn.plan())) return draft(turn);
  const answers = answersText(await turn.questions(), sent);
  if (!answers) {
    await turn.post({ role: 'assistant', text: DRAFT_READY_MESSAGE });
    return;
  }
  // The answers go in the request itself: the model may only use the user's own words.
  const planEdit = await runEdit(turn, {
    ...message,
    text: `${USE_ANSWERS_INSTRUCTION}\n\n${answers}`
  });
  await applyEdit(turn, planEdit, 'Respostas incluídas no currículo', []);
}

/**
 * An experience the diagnosis missed becomes an answer about that requirement. The
 * score stays: it only counts what the Master Profile proves.
 */
export async function addEvidence(
  turn: ChatTurn,
  { requirementId, answer }: ChatEvidence,
  message: TurnMessage
): Promise<void> {
  const question = await turn.deps.applications.declaredQuestion(turn.applicationId, requirementId);
  const answers = [{ questionId: question.id, answer }];
  if (await turn.plan()) return proceed(turn, answers, message);
  const cards = await saveAnswers(turn, answers);
  await turn.post({
    role: 'assistant',
    text: `${answersNoted(1)}${cards.length ? ` ${ADD_SUGGESTIONS_PROMPT}` : ''}`,
    cards
  });
}
