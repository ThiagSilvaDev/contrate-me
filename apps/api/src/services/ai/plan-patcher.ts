import { z } from 'zod';
import {
  aliasGroup,
  formatPeriod,
  MAX_AI_HEADLINE_LENGTH,
  normalizeLookupKey,
  planHeadline,
  type FullProfile,
  type TailoringPlan
} from '@contrate-me/shared';
import {
  expandKnownTerms,
  patchGroundedText,
  type Evidence,
  profileEvidence,
  recordEvidence,
  type ProjectedProfile,
  type RewriteRejection
} from './evidence-guard.js';

const textPatchSchema = z.object({
  included: z.boolean().optional(),
  proposed: z.string().trim().min(1).optional(),
  evidenceIds: z.array(z.string()).default([]),
  reason: z.string().optional()
});

const recordPatchSchema = z.object({
  id: z.string(),
  included: z.boolean().optional(),
  reason: z.string().optional(),
  bullets: z.array(textPatchSchema.extend({ id: z.string() })).default([]),
  /** Bullet ids in their new order; bullets left out keep their relative order after these. */
  bulletOrder: z.array(z.string()).optional()
});

export const planPatchSchema = z.object({
  summary: textPatchSchema.omit({ included: true }).optional(),
  /** Too long headlines are rejected by `applyPlanPatch`, not here, so the rest of the patch survives. */
  headline: textPatchSchema.omit({ included: true }).optional(),
  experiences: z.array(recordPatchSchema).default([]),
  projects: z.array(recordPatchSchema).default([]),
  skillCategories: z
    .array(
      z.object({
        id: z.string(),
        included: z.boolean().optional(),
        proposedSkills: z.array(z.string()).optional(),
        reason: z.string().optional()
      })
    )
    .default([]),
  selectedEducationIds: z.array(z.string()).optional(),
  selectedCertificationIds: z.array(z.string()).optional(),
  selectedLanguageIds: z.array(z.string()).optional(),
  refinementNote: z.string().optional()
});

const assessmentSchema = z.object({
  id: z.string(),
  status: z.enum(['supported', 'partial', 'missing']),
  evidenceIds: z.array(z.string()).default([]),
  note: z.string().optional()
});

export const proposalSchema = planPatchSchema.extend({
  strategySummary: z.string().default(''),
  assessments: z.array(assessmentSchema)
});

/** Proposal built on a diagnosis that was already assessed (and possibly focused by the user). */
export const diagnosedProposalSchema = planPatchSchema.extend({
  strategySummary: z.string().optional()
});

export const fitSchema = z.object({
  strategySummary: z.string().default(''),
  assessments: z.array(assessmentSchema)
});

export type PlanPatch = z.infer<typeof planPatchSchema>;

function createInitialTextProposal(original: string) {
  return {
    original,
    proposed: original,
    finalText: original,
    included: true as const,
    decision: 'approved' as const,
    reason: ''
  };
}

function createBaseRecordPlan(
  record: FullProfile['experiences'][number] | FullProfile['projects'][number]
) {
  return {
    id: record.id,
    included: true,
    reason: '',
    period: formatPeriod(record.startDate, record.endDate, { isCurrent: record.isCurrent }),
    bullets: record.bullets.map((bullet) => ({
      id: bullet.id,
      ...createInitialTextProposal(bullet.content)
    }))
  };
}

export function basePlan(profile: FullProfile): TailoringPlan {
  return {
    matchScore: 0,
    strengths: [],
    gaps: [],
    strategySummary: '',
    summary: createInitialTextProposal(profile.basics.summary),
    headline: createInitialTextProposal(profile.basics.headline),
    experiences: profile.experiences.map((record) => ({
      ...createBaseRecordPlan(record),
      company: record.company,
      role: record.role
    })),
    projects: profile.projects.map((record) => ({
      ...createBaseRecordPlan(record),
      name: record.name,
      techStack: record.techStack
    })),
    skillCategories: profile.skillCategories.map(({ id, name, skills }) => ({
      id,
      name,
      included: true,
      reason: '',
      originalSkills: skills,
      proposedSkills: [...skills],
      finalSkills: [...skills]
    })),
    selectedEducationIds: profile.educations.map(({ id }) => id),
    selectedCertificationIds: profile.certifications.map(({ id }) => id),
    selectedLanguageIds: profile.languages.map(({ id }) => id),
    refinementHistory: []
  };
}

/** Job terms, profile skills and tech stacks, plus their equivalent spellings. */
function collectKnownTerms(profile: ProjectedProfile, jobKeywords: string[]): string[] {
  return expandKnownTerms([
    ...jobKeywords,
    ...profile.skillCategories.flatMap(({ skills }) => skills),
    ...profile.projects.flatMap(({ techStack }) => techStack)
  ]);
}

function patchRecordItems<
  T extends TailoringPlan['experiences'][number] | TailoringPlan['projects'][number]
>(
  records: T[],
  changes: PlanPatch['experiences'],
  sources: Parameters<typeof recordEvidence>[0][],
  knownTerms: string[],
  reject: (rejection: RewriteRejection) => void
): T[] {
  const byId = new Map(changes.map((item) => [item.id, item]));
  const sourcesById = new Map(sources.map((item) => [item.id, item]));
  return records.map((record) => {
    const change = byId.get(record.id);
    const source = sourcesById.get(record.id);
    if (!change || !source) return record;
    const evidence = recordEvidence(source);
    const bulletChanges = new Map(change.bullets.map((bullet) => [bullet.id, bullet]));
    return {
      ...record,
      included: change.included ?? record.included,
      reason: change.reason ?? record.reason,
      bullets: orderBullets(
        record.bullets.map((bullet) =>
          patchGroundedText(
            bullet,
            bulletChanges.get(bullet.id),
            evidence,
            knownTerms,
            reject,
            bullet.id
          )
        ),
        change.bulletOrder
      )
    };
  });
}

function orderBullets<B extends { id: string }>(bullets: B[], order: string[] | undefined): B[] {
  if (!order?.length) return bullets;
  const byId = new Map(bullets.map((bullet) => [bullet.id, bullet]));
  const ordered = [...new Set(order)].flatMap((id) => byId.get(id) ?? []);
  return [...ordered, ...bullets.filter((bullet) => !ordered.includes(bullet))];
}

function patchSkillCategories(
  categories: TailoringPlan['skillCategories'],
  changes: PlanPatch['skillCategories'],
  sources: ProjectedProfile['skillCategories']
): TailoringPlan['skillCategories'] {
  const categoryChanges = new Map(changes.map((item) => [item.id, item]));
  return categories.map((category) => {
    const change = categoryChanges.get(category.id);
    const source = sources.find(({ id }) => id === category.id);
    if (!change || !source) return category;
    const allowed = new Map(source.skills.map((skill) => [normalizeLookupKey(skill), skill]));
    // A skill picked in the job's spelling ("JavaScript" for a stored "JS") maps back
    // to the stored skill: the user's own wording is kept, and nothing new is added.
    const stored = (skill: string) =>
      allowed.get(normalizeLookupKey(skill)) ??
      aliasGroup(skill)
        ?.map((alias) => allowed.get(alias))
        .find((match) => match !== undefined);
    const skills = [
      ...new Set(change.proposedSkills?.map(stored).filter((skill) => skill !== undefined))
    ];
    return {
      ...category,
      included: change.included ?? category.included,
      reason: change.reason ?? category.reason,
      ...(skills.length || change.proposedSkills?.length === 0
        ? { proposedSkills: skills, finalSkills: skills }
        : {})
    };
  });
}

function selectValidIds(
  current: string[],
  changes: string[] | undefined,
  records: { id: string }[]
): string[] {
  if (changes === undefined || !changes.length) return changes ?? current;
  const allowed = new Set(records.map(({ id }) => id));
  const valid = [...new Set(changes.filter((id) => allowed.has(id)))];
  return valid.length ? valid : current;
}

/**
 * The headline follows the summary's evidence rules and must also fit one line:
 * a longer proposal is rejected and the current headline is kept.
 */
function patchHeadline(
  current: NonNullable<TailoringPlan['headline']>,
  patch: PlanPatch['headline'],
  evidence: Evidence[],
  knownTerms: string[],
  reject: (rejection: RewriteRejection) => void
): NonNullable<TailoringPlan['headline']> {
  const proposed = patch?.proposed?.trim();
  if (patch && proposed && proposed.length > MAX_AI_HEADLINE_LENGTH) {
    reject({ id: 'headline', reason: 'length', limit: MAX_AI_HEADLINE_LENGTH });
    return current;
  }
  return patchGroundedText(current, patch, evidence, knownTerms, reject, 'headline');
}

/**
 * Applies a model patch over a plan. Rewrites the evidence guard rejects keep the
 * current text and are appended to `rejections` when given. `timeline` holds the
 * computed years of experience (see `timelineEvidence`): only the summary and the
 * headline may cite them; bullets stay limited to their own record.
 */
export function applyPlanPatch(
  plan: TailoringPlan,
  patch: PlanPatch,
  profile: ProjectedProfile,
  jobKeywords: string[],
  rejections?: RewriteRejection[],
  timeline: Evidence[] = []
): TailoringPlan {
  const knownTerms = collectKnownTerms(profile, jobKeywords);
  const reject = (rejection: RewriteRejection) => rejections?.push(rejection);
  const wholeProfile = [...profileEvidence(profile), ...timeline];
  return {
    ...plan,
    summary: patchGroundedText(plan.summary, patch.summary, wholeProfile, knownTerms, reject),
    headline: patchHeadline(
      planHeadline(plan, profile.basics),
      patch.headline,
      wholeProfile,
      knownTerms,
      reject
    ),
    experiences: patchRecordItems(
      plan.experiences,
      patch.experiences,
      profile.experiences,
      knownTerms,
      reject
    ),
    projects: patchRecordItems(plan.projects, patch.projects, profile.projects, knownTerms, reject),
    skillCategories: patchSkillCategories(
      plan.skillCategories,
      patch.skillCategories,
      profile.skillCategories
    ),
    selectedEducationIds: selectValidIds(
      plan.selectedEducationIds,
      patch.selectedEducationIds,
      profile.educations
    ),
    selectedCertificationIds: selectValidIds(
      plan.selectedCertificationIds,
      patch.selectedCertificationIds,
      profile.certifications
    ),
    selectedLanguageIds: selectValidIds(
      plan.selectedLanguageIds,
      patch.selectedLanguageIds,
      profile.languages
    )
  };
}
