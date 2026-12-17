import { CircleCheck, CircleDotDashed, CircleX } from '@lucide/svelte';
import type {
  EvidenceQuestionSet,
  FitAssessment,
  FitRequirement,
  JobAnalysis
} from '@contrate-me/shared';

export const FIT_STATUS: Record<
  FitRequirement['status'],
  { label: string; icon: typeof CircleCheck; text: string }
> = {
  supported: { label: 'Comprovado', icon: CircleCheck, text: 'text-success' },
  partial: { label: 'Evidência parcial', icon: CircleDotDashed, text: 'text-warning' },
  missing: { label: 'Sem evidência', icon: CircleX, text: 'text-danger' }
};

/** A requirement of the job, with its diagnosis once there is one. */
export interface RequirementRow {
  key: string;
  text: string;
  minYears?: number;
  assessment: Pick<FitRequirement, 'status' | 'note' | 'focus'> | null;
}

export interface RequirementGroup {
  priority: FitRequirement['priority'];
  title: string;
  rows: RequirementRow[];
}

const textKey = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * The requirements of a job, each one once: from the diagnosis when there is one,
 * from the job analysis otherwise. Groups without requirements are left out.
 */
export function requirementGroups(
  analysis: Pick<JobAnalysis, 'mustHaveRequirements' | 'niceToHaveRequirements'>,
  fit: Pick<FitAssessment, 'requirements'> | null
): RequirementGroup[] {
  const sources = [
    {
      priority: 'required' as const,
      title: 'Obrigatórios',
      items: analysis.mustHaveRequirements
    },
    {
      priority: 'preferred' as const,
      title: 'Desejáveis',
      items: analysis.niceToHaveRequirements
    }
  ];
  // The diagnosis keeps the text of the analysis but not its years. The first one
  // wins, as it does when the diagnosis drops a requirement listed twice.
  const years = new Map<string, number | undefined>();
  for (const { text, minYears } of sources.flatMap(({ items }) => items)) {
    if (!years.has(textKey(text))) years.set(textKey(text), minYears);
  }
  return sources
    .map(({ priority, title, items }) => ({
      priority,
      title,
      rows: fit?.requirements.length
        ? fit.requirements
            .filter((requirement) => requirement.priority === priority)
            .map(({ id, text, status, note, focus }) => ({
              key: id,
              text,
              minYears: years.get(textKey(text)),
              assessment: { status, note, focus }
            }))
        : items.map(({ text, minYears }, index) => ({
            key: `${priority}-${index}`,
            text,
            minYears,
            assessment: null
          }))
    }))
    .filter(({ rows }) => rows.length > 0);
}

/** Answers the résumé already uses but the Master Profile, and so the score, does not. */
export function hasAnswersOutsideProfile(
  questions: EvidenceQuestionSet | null | undefined
): boolean {
  return Boolean(questions?.questions.some(({ answer, addedAt }) => answer.trim() && !addedAt));
}
