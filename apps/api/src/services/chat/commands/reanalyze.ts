import { fitCard } from '../cards.js';
import { fitText, newJobTextRead, STATUS } from '../copy.js';
import type { ChatTurn } from '../turn.js';
import { draft, openQuestions, postQuestions } from './pipeline.js';

/**
 * Replaces the job text and redoes the analysis and the diagnosis. The résumé stays
 * as it is; without one, the pipeline goes on to new evidence questions.
 */
export async function reanalyze(turn: ChatTurn, jobText: string): Promise<void> {
  const { applications } = turn.deps;
  const id = turn.applicationId;
  turn.status('analyzing', STATUS.analyzingNewText);
  const detail = await applications.reanalyzeJob(id, jobText, turn.model, () =>
    turn.status('assessing', STATUS.assessing)
  );
  // Already stored, so the cards are posted even if the user stopped.
  const analysis = detail.jobAnalysis!;
  const fit = detail.fitAssessment!;
  await turn.post({
    role: 'assistant',
    text: newJobTextRead(analysis.title, analysis.company),
    cards: [{ kind: 'job', analysis }]
  });
  const drafted = Boolean(detail.tailoringPlan);
  await turn.post({
    role: 'assistant',
    text: drafted
      ? `${fitText(fit)} O currículo não mudou. Se quiser, peça um ajuste para o novo texto da vaga.`
      : fitText(fit),
    cards: [fitCard(fit)]
  });
  if (drafted) return;

  turn.status('questions', STATUS.questions);
  const { evidenceQuestions } = await applications.generateEvidenceQuestions(id, turn.model);
  const open = openQuestions(evidenceQuestions?.questions);
  if (open.length) await postQuestions(turn, open);
  else await draft(turn);
}
