import {
  normalizeLookupKey,
  normalizeSearchText,
  planFitFields,
  type FitRequirement,
  type JobAnalysis,
  type JobRequirementItem,
  type RequirementFocus
} from '@contrate-me/shared';
import { profileEvidence, type Evidence, type ProjectedProfile } from './evidence-guard.js';

export interface JobRequirement {
  id: string;
  text: string;
  priority: 'required' | 'preferred';
  /** Minimum years the posting states; caps a `supported` status (see `evaluateFit`). */
  minYears?: number;
}

export interface RawRequirementAssessment {
  id: string;
  status: 'supported' | 'partial' | 'missing';
  evidenceIds: string[];
  note?: string;
}

/** Schedule, salary and work-model wording: job conditions, never résumé requirements. */
function isJobCondition(text: string): boolean {
  const plain = normalizeSearchText(text);
  const schedule =
    /disponibilidade (?:de horario|para (?:jornada|trabalhar|turno))|carga horaria|meio periodo|periodo integral|work schedule|shift availability|horario comercial|(?:jornada|turno|expediente) (?:de|das|noturn[oa]|diurn[oa])/;
  const compensation =
    /pretensao salarial|faixa salarial|^(?:salario|salary|compensation)(?:\s|:|$)/;
  const workArrangement =
    /^(?:remoto|presencial|hibrid[oa]|remote|hybrid|on-site)$|(?:modelo|regime|modalidade|trabalho) (?:presencial|hibrid[oa]|remoto)|(?:hybrid|remote|on-site) (?:work|schedule|role)\b/;
  return schedule.test(plain) || compensation.test(plain) || workArrangement.test(plain);
}

/**
 * Safety net for the analysis prompt: drops working conditions (schedule, salary,
 * work model) that a résumé cannot evidence, so they never lower the match score.
 */
export function filterResumeGaps(gaps: string[]): string[] {
  return gaps.map((gap) => gap.trim()).filter((gap) => gap && !isJobCondition(gap));
}

/**
 * Splits the requirements the model returned into résumé requirements and job
 * conditions caught by `filterResumeGaps`; the caller moves the latter to
 * `eligibility`, where the user confirms them.
 */
export function splitJobConditions(items: JobRequirementItem[]): {
  requirements: JobRequirementItem[];
  conditions: string[];
} {
  const requirements: JobRequirementItem[] = [];
  const conditions: string[] = [];
  for (const item of items) {
    const text = item.text.trim();
    if (!text) continue;
    if (isJobCondition(text)) conditions.push(text);
    else requirements.push({ ...item, text });
  }
  return { requirements, conditions };
}

export function jobRequirements(job: JobAnalysis): JobRequirement[] {
  const seen = new Set<string>();
  const collect = (items: JobRequirementItem[], priority: 'required' | 'preferred') =>
    splitJobConditions(items).requirements.flatMap(({ text, minYears }) => {
      const key = normalizeLookupKey(text);
      if (seen.has(key)) return [];
      seen.add(key);
      return [
        {
          id: `requirement-${seen.size}`,
          text,
          priority,
          ...(minYears !== undefined ? { minYears } : {})
        }
      ];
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

/**
 * True when the requirement states minimum years and the computed years it cites
 * fall short. Only cited timeline items count: the app never infers years the
 * model did not cite, and it only downgrades, never upgrades, a status.
 */
function belowMinYears(
  { minYears }: JobRequirement,
  evidenceIds: string[],
  timelineYears: Map<string, number>
): boolean {
  if (minYears === undefined) return false;
  const cited = evidenceIds.flatMap((id) => timelineYears.get(id) ?? []);
  return cited.length > 0 && Math.max(...cited) < minYears;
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
 * at most `partial`, and so is one whose cited timeline years fall short of its
 * `minYears`.
 */
export function evaluateFit(
  requirements: JobRequirement[],
  assessments: RawRequirementAssessment[],
  profile: ProjectedProfile,
  { focus = () => 'normal', timeline = [] }: EvaluateFitOptions = {}
): { matchScore: number; requirements: FitRequirement[] } {
  const evidence = new Set([...profileEvidence(profile), ...timeline].map(({ id }) => id));
  const declared = declaredEvidenceIds(profile);
  const timelineYears = new Map(
    timeline.flatMap(({ id, years }) => (years !== undefined ? [[id, years] as const] : []))
  );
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
      grounded === 'supported' &&
      (evidenceIds.every((evidenceId) => declared.has(evidenceId)) ||
        belowMinYears(item, evidenceIds, timelineYears))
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
