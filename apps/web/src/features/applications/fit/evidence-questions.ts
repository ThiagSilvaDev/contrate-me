import {
  formatPeriod,
  type EvidenceQuestion,
  type FitRequirement,
  type FullProfile
} from '@contrate-me/shared';

/** An experience or project that can receive a new bullet. */
export interface BulletTarget {
  id: string;
  kind: 'experience' | 'project';
  /** Main line: role or project name. */
  title: string;
  /** Secondary line: company or project context. */
  subtitle: string;
  period: string;
  /** One-line label used in summaries, e.g. "Backend Dev · Acme". */
  label: string;
}

export function bulletTargets(profile: FullProfile): BulletTarget[] {
  return [
    ...profile.experiences.map(({ id, role, company, startDate, endDate, isCurrent }) => ({
      id,
      kind: 'experience' as const,
      title: role,
      subtitle: company,
      period: formatPeriod(startDate, endDate, { isCurrent }),
      label: [role, company].filter(Boolean).join(' · ')
    })),
    ...profile.projects.map(({ id, name, roleOrContext, startDate, endDate, isCurrent }) => ({
      id,
      kind: 'project' as const,
      title: name,
      subtitle: roleOrContext,
      period: formatPeriod(startDate, endDate, { isCurrent }),
      label: `Projeto ${name}`
    }))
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
 * Where a question stands in the flow: waiting for an answer, skipped for now,
 * answered and polished by the AI into a suggestion, or already in the profile.
 */
export type QuestionStatus = 'pending' | 'skipped' | 'suggested' | 'added';

export function questionStatus(question: EvidenceQuestion, skipped: boolean): QuestionStatus {
  if (question.addedAt) return 'added';
  if (question.suggestion) return 'suggested';
  return skipped ? 'skipped' : 'pending';
}

/**
 * The next question still waiting for the user after `afterId` (wrapping
 * around), preferring unanswered ones over skipped ones.
 */
export function nextOpenQuestion(
  questions: EvidenceQuestion[],
  skipped: ReadonlySet<string>,
  afterId?: string
): string | undefined {
  const start = afterId ? questions.findIndex(({ id }) => id === afterId) + 1 : 0;
  const ordered = [...questions.slice(start), ...questions.slice(0, start)].filter(
    ({ id }) => id !== afterId
  );
  const open = (allowSkipped: boolean) =>
    ordered.find((question) => {
      const status = questionStatus(question, skipped.has(question.id));
      return status === 'pending' || (allowSkipped && status === 'skipped');
    })?.id;
  return open(false) ?? open(true);
}
