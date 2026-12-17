import type { ChatRequest } from '@contrate-me/shared';
import type { ChatTurn, TurnMessage } from '../turn.js';
import { edit } from './edit.js';
import { generate } from './generate.js';
import { askQuestions, continuePipeline, reassess } from './pipeline.js';
import { addEvidence, proceed } from './proceed.js';
import { question } from './question.js';
import { reanalyze } from './reanalyze.js';

/** Runs what a turn asks for: a typed intent or a button command. The model never picks it. */
export function runCommand(
  turn: ChatTurn,
  request: ChatRequest,
  message: TurnMessage
): Promise<void> {
  if ('intent' in request) {
    return request.intent === 'edit' ? edit(turn, message) : question(turn, message);
  }
  switch (request.command) {
    case 'continue':
      return continuePipeline(turn);
    case 'proceed':
      return proceed(turn, request.answers, message);
    case 'generate':
      return generate(turn);
    case 'reassess':
      return reassess(turn);
    case 'ask_questions':
      return askQuestions(turn);
    case 'reanalyze':
      return reanalyze(turn, request.jobText ?? '');
    case 'add_evidence':
      return addEvidence(turn, request.evidence!, message);
  }
}
