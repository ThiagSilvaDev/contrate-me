import { CHAT_HISTORY_WINDOW, type ChatCard } from '@contrate-me/shared';
import { HttpError } from '../../../lib/http-error.js';
import * as chatRepo from '../../../repositories/chat-repository.js';
import { getFullProfile } from '../../../repositories/profile-repository.js';
import type { ChatEditResult, ChatTurnContext } from '../../ai/index.js';
import {
  requireJobAnalysis,
  rowFit,
  rowInstructionSkills,
  sizeTarget
} from '../../application-service.js';
import { rejectedChanges } from '../cards.js';
import { conversationHistory } from '../conversation.js';
import { clip, NO_DRAFT_MESSAGE, NOTHING_APPLIED_NOTE, STATUS } from '../copy.js';
import { saveAnswers } from '../evidence-answers.js';
import { rowPlan, rowQuestions } from '../plan-store.js';
import type { ChatTurn, TurnMessage } from '../turn.js';

/** What the model made of an edit, and the stored plan it worked on. */
export interface PlanEdit {
  result: ChatEditResult;
  basedOn: string | null;
}

/** The facts, the plan and the latest messages, for both chat model calls. */
export async function turnContext(
  turn: ChatTurn,
  { text, references, userMessageId }: TurnMessage
): Promise<ChatTurnContext> {
  const { db } = turn.deps;
  const row = await turn.row();
  const messages = await chatRepo.listMessages(db, turn.applicationId);
  return {
    profile: await getFullProfile(db),
    jobAnalysis: requireJobAnalysis(row),
    fit: rowFit(row),
    plan: rowPlan(row),
    questions: rowQuestions(row),
    conversation: conversationHistory(messages, CHAT_HISTORY_WINDOW, userMessageId),
    references,
    message: text,
    size: await sizeTarget(db, row),
    instructionSkills: rowInstructionSkills(row)
  };
}

/** Asks the model for an edit of the stored plan, remembering which plan it saw. */
export async function runEdit(turn: ChatTurn, message: TurnMessage): Promise<PlanEdit> {
  const basedOn = (await turn.row()).tailoringPlanJson;
  const context = await turnContext(turn, message);
  if (!context.plan) throw new HttpError(400, NO_DRAFT_MESSAGE);
  turn.status('thinking', STATUS.editing);
  const result = await turn.deps.ai.chatEdit({ ...context, plan: context.plan }, turn.model);
  turn.check();
  return { result, basedOn };
}

/** Posts the model's reply and, for an edit that changed the plan, stores the new plan. */
export async function applyEdit(
  turn: ChatTurn,
  { result, basedOn }: PlanEdit,
  label: string,
  suggestions: ChatCard[]
): Promise<void> {
  if (result.action === 'answer') {
    await turn.post({ role: 'assistant', text: result.reply, cards: suggestions });
    return;
  }
  const current = (await turn.plan())!;
  const rejected = rejectedChanges(current, result.rejections);
  if (!result.plan) {
    const why = rejected.length
      ? ` Não apliquei: ${rejected.map(({ label, reason }) => `${label} (${reason})`).join('; ')}`
      : '';
    await turn.post({ role: 'assistant', text: `${result.reply}${why}`, cards: suggestions });
    await turn.post({ role: 'note', text: NOTHING_APPLIED_NOTE });
    return;
  }
  turn.check();
  await turn.store.commitPlan(turn, current, result.plan, {
    origin: 'ai',
    label,
    role: 'assistant',
    text: result.reply,
    rejected,
    extraCards: suggestions,
    basedOn
  });
}

/** The checkpoint label of an AI edit: the user's latest message, shortened. */
async function turnLabel(turn: ChatTurn): Promise<string> {
  const last = (await chatRepo.recentMessages(turn.deps.db, turn.applicationId, 4))
    .filter(({ role }) => role === 'user')
    .at(-1);
  return clip(last?.text.replace(/\s+/g, ' ').trim() ?? 'Alteração da IA', 58);
}

/** A résumé change the user typed. It may also answer a question or set the focus. */
export async function edit(turn: ChatTurn, message: TurnMessage): Promise<void> {
  const planEdit = await runEdit(turn, message);
  const { result } = planEdit;
  // The model picked these answers: an id it made up is not the user's mistake.
  const asked = new Set((await turn.questions()).map(({ id }) => id));
  const suggestions = await saveAnswers(
    turn,
    result.answers.filter(({ questionId }) => asked.has(questionId))
  );
  const fit = rowFit(await turn.row());
  const known = new Set(fit?.requirements.map(({ id }) => id));
  const focus = Object.fromEntries(Object.entries(result.focus).filter(([id]) => known.has(id)));
  if (Object.keys(focus).length) {
    await turn.deps.applications.saveFitFocus(turn.applicationId, focus);
  }
  await applyEdit(turn, planEdit, await turnLabel(turn), suggestions);
}
