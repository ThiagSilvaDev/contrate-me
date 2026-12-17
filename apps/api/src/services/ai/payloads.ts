import {
  planContentSize,
  planHeadline,
  resolveProposalText,
  resumeWordBudget,
  type FitAssessment,
  type JobAnalysis,
  type TailoringPlan
} from '@contrate-me/shared';
import type { PromptInstructionSkill, ResumeSizeTarget } from './ai-client.js';
import type { ProjectedProfile } from './evidence-guard.js';
import type { PlanPatch } from './plan-patcher.js';

/**
 * Job terms a rewrite may use only when its cited evidence already has them.
 * Analyses stored before `technologies` existed lack that field.
 */
export function jobTerms({ keywords, technologies = [] }: JobAnalysis): string[] {
  return [...keywords, ...technologies];
}

/** Terms worth a years-of-experience figure: the job's and the profile's own skills. */
export function timelineTerms(profile: ProjectedProfile, jobAnalysis: JobAnalysis): string[] {
  return [
    ...jobTerms(jobAnalysis),
    ...profile.skillCategories.flatMap(({ skills }) => skills),
    ...profile.projects.flatMap(({ techStack }) => techStack)
  ];
}

/** Skills only reach the payload when there are any, so prompts without them stay unchanged. */
export function instructionSkillsField(instructionSkills: PromptInstructionSkill[]) {
  return instructionSkills.length ? { instructionSkills } : {};
}

/** The diagnosis as the model sees it; `note` only goes to the steps that read it. */
export function requirementsPayload(fit: FitAssessment, { withNote }: { withNote: boolean }) {
  return fit.requirements.map(({ id, text, priority, status, evidenceIds, focus, note }) => ({
    id,
    text,
    priority,
    status,
    evidenceIds,
    focus,
    ...(withNote ? { note } : {})
  }));
}

/** Current size of a plan and, when there is a target, its word budget. */
export function resumeSize(plan: TailoringPlan, target?: ResumeSizeTarget) {
  const { words, bullets } = planContentSize(plan);
  return {
    estimatedWords: words,
    includedBullets: bullets,
    ...(target?.targetPages
      ? {
          targetPages: target.targetPages,
          wordBudget: resumeWordBudget(target.targetPages, target.densityPreset)
        }
      : {})
  };
}

/** The plan's content, to tell whether a patch changed it: explanations and sources do not count. */
export function comparable(plan: TailoringPlan): string {
  return JSON.stringify(plan, (key, value: unknown) =>
    key === 'reason' || key === 'evidenceIds' ? undefined : value
  );
}

/** Ids of the items a patch proposes new text for. */
export function proposedIds(patch: PlanPatch): Set<string> {
  return new Set([
    ...(patch.summary?.proposed ? ['summary'] : []),
    ...(patch.headline?.proposed ? ['headline'] : []),
    ...[...patch.experiences, ...patch.projects].flatMap(({ bullets }) =>
      bullets.filter(({ proposed }) => proposed).map(({ id }) => id)
    )
  ]);
}

/** The plan as the model sees it: effective texts, inclusions, order and selections. */
export function currentPlanPayload(plan: TailoringPlan, masterProfile: ProjectedProfile) {
  const text = (item: TailoringPlan['summary']) => ({
    included: item.included,
    decision: item.decision,
    text: resolveProposalText(item)
  });
  const record = ({
    id,
    included,
    bullets
  }: TailoringPlan['experiences'][number] | TailoringPlan['projects'][number]) => ({
    id,
    included,
    bullets: bullets.map((bullet) => ({ id: bullet.id, ...text(bullet) }))
  });
  return {
    headline: text(planHeadline(plan, masterProfile.basics)),
    summary: text(plan.summary),
    experiences: plan.experiences.map(record),
    projects: plan.projects.map(record),
    skillCategories: plan.skillCategories.map(({ id, included, finalSkills }) => ({
      id,
      included,
      finalSkills
    })),
    selectedEducationIds: plan.selectedEducationIds,
    selectedCertificationIds: plan.selectedCertificationIds,
    selectedLanguageIds: plan.selectedLanguageIds,
    ...(plan.sectionOrder?.length ? { sectionOrder: plan.sectionOrder } : {})
  };
}
