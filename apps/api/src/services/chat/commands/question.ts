import { STATUS } from '../copy.js';
import type { ChatTurn, TurnMessage } from '../turn.js';
import { turnContext } from './edit.js';

/** A question: the reply is all it stores. A change asked here becomes a button. */
export async function question(turn: ChatTurn, message: TurnMessage): Promise<void> {
  turn.status('thinking', STATUS.thinking);
  const { reply, suggestedEdit } = await turn.deps.ai.chatQuestion(
    await turnContext(turn, message),
    turn.model
  );
  turn.check();
  await turn.post({
    role: 'assistant',
    text: reply,
    cards: suggestedEdit
      ? [{ kind: 'edit_suggestion', instruction: suggestedEdit, references: message.references }]
      : []
  });
}
