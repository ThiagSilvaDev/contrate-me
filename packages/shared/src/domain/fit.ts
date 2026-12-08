import type { FitAssessment, TailoringPlan } from '../schemas/application.js';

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
    requirementAssessments: fit.requirements.map(
      ({ requirement, priority, status, evidenceIds }) => ({
        requirement,
        priority,
        status,
        evidenceIds
      })
    ),
    strengths: fit.requirements
      .filter(({ status }) => status === 'supported')
      .map(({ requirement }) => requirement),
    gaps: fit.requirements.flatMap(({ requirement, status }) =>
      status === 'supported'
        ? []
        : [
            status === 'partial'
              ? `Evidência parcial de ${requirement}`
              : `Sem evidência no perfil de ${requirement}`
          ]
    )
  };
}
