import type { EvidenceQuestion, FitRequirement, FullProfile } from '@contrate-me/shared';

/** An experience or project that can receive a new bullet. */
export interface BulletTarget {
  id: string;
  label: string;
}

export function bulletTargets(profile: FullProfile): BulletTarget[] {
  return [
    ...profile.experiences.map(({ id, role, company }) => ({
      id,
      label: [role, company].filter(Boolean).join(' · ')
    })),
    ...profile.projects.map(({ id, name }) => ({ id, label: `Projeto ${name}` }))
  ];
}

/** The record the question is about, or the first one when it is about a requirement only. */
export function defaultBulletTarget(
  question: EvidenceQuestion,
  targets: BulletTarget[]
): string | undefined {
  return targets.find(({ id }) => id === question.recordId)?.id ?? targets[0]?.id;
}

/** What the question refers to, shown above it: the requirement and/or the record. */
export function questionContext(
  question: EvidenceQuestion,
  requirements: FitRequirement[],
  targets: BulletTarget[]
): string[] {
  const requirement = requirements.find(({ id }) => id === question.requirementId);
  const record = targets.find(({ id }) => id === question.recordId);
  return [
    ...(requirement ? [`Requisito: ${requirement.text}`] : []),
    ...(record ? [record.label] : [])
  ];
}

/**
 * A skill suggestion only makes sense for a requirement the profile lacks; the
 * requirement text is shown as a placeholder, so the skill is always typed by the user.
 */
export function skillSuggestion(
  question: EvidenceQuestion,
  requirements: FitRequirement[]
): string | null {
  const requirement = requirements.find(({ id }) => id === question.requirementId);
  return requirement && requirement.status !== 'supported' ? requirement.text : null;
}
