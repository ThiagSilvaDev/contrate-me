import type { EvidenceQuestion } from '@contrate-me/shared';
import * as applicationRepo from '../../../repositories/application-repository.js';
import * as chatRepo from '../../../repositories/chat-repository.js';
import { getFullProfile } from '../../../repositories/profile-repository.js';
import { basePlan } from '../../ai/index.js';
import { requireJobAnalysis, rowFit } from '../../application-service.js';
import { fitCard, hasCard, questionsCard } from '../cards.js';
import {
  draftText,
  fitText,
  jobReadText,
  NO_MORE_QUESTIONS_MESSAGE,
  questionsIntro,
  STATUS
} from '../copy.js';
import { rowPlan } from '../plan-store.js';
import type { ChatTurn } from '../turn.js';

/** The questions the user has not answered yet. */
export function openQuestions(questions: EvidenceQuestion[] | undefined): EvidenceQuestion[] {
  return (questions ?? []).filter(({ answer }) => !answer.trim());
}

export function postQuestions(turn: ChatTurn, questions: EvidenceQuestion[]): void {
  turn.post({
    role: 'assistant',
    text: questionsIntro(Boolean(turn.plan())),
    cards: [questionsCard(questions)]
  });
}

/** The stages a new application runs before the chat is free: fit, questions, draft. */
export async function continuePipeline(turn: ChatTurn): Promise<void> {
  const { applications, db } = turn.deps;
  const id = turn.applicationId;
  let row = turn.row();
  const messages = chatRepo.listMessages(db, id);

  const analysis = requireJobAnalysis(row);
  if (!hasCard(messages, 'job')) {
    // Applications made before the chat already have later stages: say so instead.
    const storedFit = rowFit(row);
    const next = rowPlan(row)
      ? 'O rascunho desta candidatura está ao lado. Peça os ajustes que quiser.'
      : storedFit
        ? ''
        : 'Agora vou comparar com o seu Perfil mestre.';
    turn.post({
      role: 'assistant',
      text: jobReadText(analysis.title, analysis.company, next),
      cards: [{ kind: 'job', analysis }, ...(storedFit ? [fitCard(storedFit)] : [])]
    });
  }

  if (!rowFit(row)) {
    turn.status('assessing', STATUS.assessing);
    const detail = await applications.assessFit(id, turn.model);
    // The stage is already stored, so its card is posted even if the user stopped.
    const fit = detail.fitAssessment!;
    turn.post({ role: 'assistant', text: fitText(fit), cards: [fitCard(fit)] });
    turn.check();
    row = turn.row();
  }

  if (rowPlan(row)) return;

  let questions = applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson)?.questions;
  if (!questions) {
    turn.status('questions', STATUS.questions);
    const detail = await applications.generateEvidenceQuestions(id, turn.model);
    questions = detail.evidenceQuestions?.questions ?? [];
  }
  const open = openQuestions(questions);
  if (open.length && !hasCard(messages, 'questions')) {
    postQuestions(turn, open);
    return;
  }
  turn.check();
  await draft(turn);
}

/** Writes the first draft and checkpoints it. */
export async function draft(turn: ChatTurn): Promise<void> {
  const { applications, db } = turn.deps;
  const id = turn.applicationId;
  turn.status('drafting', STATUS.drafting);
  const basedOn = turn.row().tailoringPlanJson;
  const proposal = await applications.draftProposal(id, turn.model);
  turn.check();
  const { plan } = proposal;
  const changes = turn.store.planChanges(id, basePlan(getFullProfile(db)), plan);
  turn.store.storePlan(
    turn,
    plan,
    { origin: 'ai', label: 'Primeiro rascunho', changeCount: changes.length },
    (checkpoints) => ({
      role: 'assistant',
      text: draftText(changes),
      cards: [{ kind: 'changes', ...checkpoints, draft: true, changes, rejected: [] }]
    }),
    { save: () => applications.saveProposal(id, proposal), basedOn }
  );
}

export async function reassess(turn: ChatTurn): Promise<void> {
  turn.status('assessing', STATUS.reassessing);
  const detail = await turn.deps.applications.assessFit(turn.applicationId, turn.model);
  // Already stored, so its card is posted even if the user stopped.
  const fit = detail.fitAssessment!;
  turn.post({ role: 'assistant', text: fitText(fit), cards: [fitCard(fit)] });
}

export async function askQuestions(turn: ChatTurn): Promise<void> {
  if (!rowFit(turn.row())) return continuePipeline(turn);
  turn.status('questions', STATUS.questions);
  const detail = await turn.deps.applications.generateEvidenceQuestions(
    turn.applicationId,
    turn.model
  );
  const open = openQuestions(detail.evidenceQuestions?.questions);
  if (open.length) {
    postQuestions(turn, open);
    return;
  }
  turn.post({ role: 'assistant', text: NO_MORE_QUESTIONS_MESSAGE });
}
