import {
  normalizeLookupKey,
  normalizeSearchText,
  planFitFields,
  type FitRequirement,
  type JobAnalysis,
  type RequirementFocus
} from '@contrate-me/shared';
import { profileEvidence, type Evidence, type ProjectedProfile } from './evidence-guard.js';

export interface JobRequirement {
  id: string;
  text: string;
  priority: 'required' | 'preferred';
}

export interface RawRequirementAssessment {
  id: string;
  status: 'supported' | 'partial' | 'missing';
  evidenceIds: string[];
  note?: string;
}

export function filterResumeGaps(gaps: string[]): string[] {
  return gaps
    .map((gap) => gap.trim())
    .filter((gap) => {
      const plain = normalizeSearchText(gap);
      if (!plain) return false;
      const schedule =
        /disponibilidade (?:de horario|para (?:jornada|trabalhar|turno))|carga horaria|meio periodo|periodo integral|work schedule|shift availability|horario comercial|(?:jornada|turno|expediente) (?:de|das|noturn[oa]|diurn[oa])/;
      const compensation =
        /pretensao salarial|faixa salarial|^(?:salario|salary|compensation)(?:\s|:|$)/;
      const workArrangement =
        /^(?:remoto|presencial|hibrid[oa]|remote|hybrid|on-site)$|(?:modelo|regime|modalidade|trabalho) (?:presencial|hibrid[oa]|remoto)|(?:hybrid|remote|on-site) (?:work|schedule|role)\b/;
      return !schedule.test(plain) && !compensation.test(plain) && !workArrangement.test(plain);
    });
}

export function jobRequirements(job: JobAnalysis): JobRequirement[] {
  const seen = new Set<string>();
  const collect = (items: string[], priority: 'required' | 'preferred') =>
    filterResumeGaps(items).flatMap((requirement) => {
      const key = normalizeLookupKey(requirement);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ id: `requirement-${seen.size}`, text: requirement, priority }];
    });
  return [
    ...collect(job.mustHaveRequirements, 'required'),
    ...collect(job.niceToHaveRequirements, 'preferred')
  ];
}

/**
 * Ids whose evidence is only self-declared: the profile headline and summary, and
 * skill lists. They can show a requirement partially, never prove it.
 */
function declaredEvidenceIds(profile: ProjectedProfile): Set<string> {
  return new Set([profile.basics.id, ...profile.skillCategories.map(({ id }) => id)]);
}

export interface EvaluateFitOptions {
  focus?: (requirement: JobRequirement) => RequirementFocus;
  /**
   * Computed years of experience (see `timelineEvidence`). They derive from the
   * experience records' dates, so, unlike declared evidence, they can support a
   * years-of-experience requirement on their own.
   */
  timeline?: Evidence[];
}

/**
 * Scores the AI assessments, keeping only evidence that exists in the profile or
 * the computed timeline. A requirement backed only by self-declared evidence is
 * at most `partial`.
 */
export function evaluateFit(
  requirements: JobRequirement[],
  assessments: RawRequirementAssessment[],
  profile: ProjectedProfile,
  { focus = () => 'normal', timeline = [] }: EvaluateFitOptions = {}
): { matchScore: number; requirements: FitRequirement[] } {
  const evidence = new Set([...profileEvidence(profile), ...timeline].map(({ id }) => id));
  const declared = declaredEvidenceIds(profile);
  const byId = new Map(assessments.map((item) => [item.id, item]));
  let total = 0;
  let points = 0;
  const assessed: FitRequirement[] = requirements.map((item) => {
    const { id, text, priority } = item;
    const assessment = byId.get(id);
    const evidenceIds = [
      ...new Set(assessment?.evidenceIds.filter((evidenceId) => evidence.has(evidenceId)))
    ];
    const grounded = assessment && evidenceIds.length ? assessment.status : 'missing';
    const status =
      grounded === 'supported' && evidenceIds.every((evidenceId) => declared.has(evidenceId))
        ? 'partial'
        : grounded;
    const weight = priority === 'required' ? 3 : 1;
    total += weight;
    points += weight * (status === 'supported' ? 1 : status === 'partial' ? 0.5 : 0);
    return {
      id,
      text,
      priority,
      status,
      evidenceIds: status === 'missing' ? [] : evidenceIds,
      focus: focus(item),
      // A note that claims evidence the guard discarded would contradict the status.
      // Capping declared evidence keeps the evidence, so its note still applies.
      note: assessment && grounded === assessment.status ? (assessment.note?.trim() ?? '') : ''
    };
  });
  return {
    matchScore: total ? Math.round((100 * points) / total) : 0,
    requirements: assessed
  };
}

export function evaluateRequirements(
  requirements: JobRequirement[],
  assessments: RawRequirementAssessment[],
  profile: ProjectedProfile,
  timeline: Evidence[] = []
) {
  const fit = evaluateFit(requirements, assessments, profile, { timeline });
  const { requirementAssessments, strengths, gaps, matchScore } = planFitFields({
    ...fit,
    strategySummary: '',
    assessedAt: ''
  });
  return { matchScore, requirementAssessments, strengths, gaps };
}
