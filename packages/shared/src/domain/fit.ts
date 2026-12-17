import type { FitAssessment } from '../schemas/job-analysis.js';
import type { TailoringPlan } from '../schemas/plan.js';

/** A diagnosis has a meaningful score only when the job had assessable requirements. */
export function fitMatchScore(fit: Pick<FitAssessment, 'matchScore' | 'requirements'> | null) {
  if (!fit || fit.requirements.length === 0) return null;
  return fit.matchScore;
}

/**
 * Diagnosis for applications created before the diagnosis step existed: the
 * requirement assessments were stored only inside the tailoring plan.
 */
export function fitFromPlan(plan: TailoringPlan | null | undefined): FitAssessment | null {
  if (!plan?.requirementAssessments) return null;
  return {
    matchScore: plan.matchScore,
    strategySummary: plan.strategySummary,
    reasoningContent: plan.reasoningContent,
    assessedAt: '',
    requirements: plan.requirementAssessments.map((assessment, index) => ({
      ...assessment,
      id: `requirement-${index + 1}`,
      focus: 'normal',
      note: ''
    }))
  };
}

/**
 * The question behind an experience the user declares for a requirement. Requirement
 * ids change with each diagnosis, so this text is what links the two.
 */
export function requirementQuestion(requirement: string): string {
  return `Qual é a sua experiência com “${requirement.trim()}”?`;
}

/** Copies a diagnosis into the plan fields that hold the score and its explanation. */
export function planFitFields(
  fit: FitAssessment
): Pick<
  TailoringPlan,
  'matchScore' | 'requirementAssessments' | 'strengths' | 'gaps' | 'strategySummary'
> {
  return {
    matchScore: fit.matchScore,
    strategySummary: fit.strategySummary,
    requirementAssessments: fit.requirements.map(({ text, priority, status, evidenceIds }) => ({
      text,
      priority,
      status,
      evidenceIds
    })),
    strengths: fit.requirements
      .filter(({ status }) => status === 'supported')
      .map(({ text }) => text),
    gaps: fit.requirements.flatMap(({ text, status }) =>
      status === 'supported'
        ? []
        : [
            status === 'partial'
              ? `Evidência parcial de ${text}`
              : `Sem evidência no perfil de ${text}`
          ]
    )
  };
}
