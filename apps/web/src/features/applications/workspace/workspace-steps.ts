/**
 * The application workspace flow: what each step is called, whether it can be opened,
 * and the one-line status shown under it in the stepper.
 */

export type WorkspaceStep = 'job' | 'diagnosis' | 'review' | 'output';

/** done: finished and current; attention: needs the user (unsaved, stale); todo: not finished. */
export type StepState = 'done' | 'attention' | 'todo';

export interface StepItem {
  id: WorkspaceStep;
  number: number;
  label: string;
  caption: string;
  state: StepState;
  enabled: boolean;
  /** Why a disabled step cannot be opened yet. */
  lockedReason?: string;
}

export interface WorkspaceStepFacts {
  hasJobAnalysis: boolean;
  /** Atomic requirements found in the posting (required and preferred). */
  requirementCount: number;
  hasDiagnosis: boolean;
  matchScore: number | null;
  /** Diagnosis requirements without full evidence (partial or missing, not ignored). */
  weakRequirementCount: number;
  hasPlan: boolean;
  reviewDirty: boolean;
  /** The saved review is the one the current files were built from. */
  reviewCurrent: boolean;
  /** Changes the review makes to the Master Profile texts (AI rewrites, edits). */
  reviewChangeCount: number;
  hasOutput: boolean;
  outputCurrent: boolean;
  canOpenOutput: boolean;
  generating: boolean;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function workspaceSteps(facts: WorkspaceStepFacts): StepItem[] {
  return [
    {
      id: 'job',
      number: 1,
      label: 'Vaga',
      enabled: true,
      state: facts.hasJobAnalysis ? 'done' : 'todo',
      caption: facts.hasJobAnalysis
        ? plural(facts.requirementCount, 'requisito', 'requisitos')
        : 'Cole a vaga'
    },
    {
      id: 'diagnosis',
      number: 2,
      label: 'Diagnóstico',
      enabled: facts.hasJobAnalysis,
      lockedReason: 'Analise a vaga primeiro',
      state: facts.hasDiagnosis ? 'done' : 'todo',
      caption: !facts.hasDiagnosis
        ? 'Compare com seu perfil'
        : facts.matchScore === null
          ? 'Sem requisitos avaliáveis'
          : facts.weakRequirementCount
            ? `${facts.matchScore}% · ${plural(facts.weakRequirementCount, 'ponto fraco', 'pontos fracos')}`
            : `${facts.matchScore}% de aderência`
    },
    {
      id: 'review',
      number: 3,
      label: 'Revisão',
      enabled: facts.hasPlan,
      lockedReason: 'Gere a proposta no diagnóstico',
      state: facts.reviewDirty ? 'attention' : facts.reviewCurrent ? 'done' : 'todo',
      caption: !facts.hasPlan
        ? 'Gere a proposta'
        : facts.reviewDirty
          ? 'Alterações não salvas'
          : facts.reviewCurrent
            ? 'Aprovada'
            : plural(facts.reviewChangeCount, 'alteração', 'alterações')
    },
    {
      id: 'output',
      number: 4,
      label: 'Word & PDF',
      enabled: facts.canOpenOutput,
      lockedReason: 'Aprove a revisão para gerar os arquivos',
      state: facts.generating
        ? 'todo'
        : facts.outputCurrent
          ? 'done'
          : facts.hasOutput
            ? 'attention'
            : 'todo',
      caption: facts.generating
        ? 'Gerando…'
        : facts.outputCurrent
          ? 'Arquivos prontos'
          : facts.hasOutput
            ? 'Desatualizado'
            : 'Aprove a revisão'
    }
  ];
}

/** The step a saved application opens on: where the user most likely left off. */
export function initialStep(application: {
  status: string;
  hasDocx?: boolean;
  hasPdf?: boolean;
  tailoringPlan: unknown;
  jobAnalysis: unknown;
}): WorkspaceStep {
  if (application.status === 'reviewing' && application.tailoringPlan) return 'review';
  if (application.hasDocx || application.hasPdf) return 'output';
  if (application.tailoringPlan) return 'review';
  if (application.jobAnalysis) return 'diagnosis';
  return 'job';
}
