import { z } from 'zod';
import {
  DEFAULT_RESUME_SECTION_ORDER,
  ResumeSectionKeySchema,
  type ResumeSectionKey
} from '../domain/resume-sections.js';
import {
  CertificationInputSchema,
  EducationInputSchema,
  ExperienceInputSchema,
  LanguageInputSchema,
  ProfileInputSchema,
  ProjectInputSchema
} from './profile.js';
import { RequirementAssessmentSchema } from './job-analysis.js';

export { DEFAULT_RESUME_SECTION_ORDER, ResumeSectionKeySchema, type ResumeSectionKey };

export const ProposalDecisionSchema = z.enum(['approved', 'edited', 'original']);
export type ProposalDecision = z.infer<typeof ProposalDecisionSchema>;

export const BulletProposalSchema = z.object({
  id: z.string(),
  original: z.string(),
  proposed: z.string(),
  reason: z.string().default(''),
  included: z.boolean().default(true),
  decision: ProposalDecisionSchema.default('approved'),
  finalText: z.string(),
  /** Profile items and answers an AI rewrite cited, already checked by the evidence guard. */
  evidenceIds: z.array(z.string()).optional()
});

export const ExperienceProposalSchema = z.object({
  id: z.string(),
  company: z.string(),
  role: z.string(),
  period: z.string(),
  included: z.boolean().default(true),
  reason: z.string().default(''),
  bullets: z.array(BulletProposalSchema).default([])
});

export const ProjectProposalSchema = z.object({
  id: z.string(),
  name: z.string(),
  techStack: z.array(z.string()).default([]),
  period: z.string().default(''),
  included: z.boolean().default(true),
  reason: z.string().default(''),
  bullets: z.array(BulletProposalSchema).default([])
});

export const SkillCategoryProposalSchema = z.object({
  id: z.string(),
  name: z.string(),
  originalSkills: z.array(z.string()).default([]),
  proposedSkills: z.array(z.string()).default([]),
  finalSkills: z.array(z.string()).optional(),
  included: z.boolean().default(true),
  reason: z.string().default('')
});

export const SummaryProposalSchema = z.object({
  included: z.boolean().default(true),
  original: z.string().default(''),
  proposed: z.string().default(''),
  reason: z.string().default(''),
  decision: ProposalDecisionSchema.default('approved'),
  finalText: z.string().default(''),
  /** Profile items and answers an AI rewrite cited, already checked by the evidence guard. */
  evidenceIds: z.array(z.string()).optional()
});

/**
 * The headline (the line under the name) reviewed like the summary. It is always
 * printed, so `included` is fixed to true.
 */
export const HeadlineProposalSchema = SummaryProposalSchema.extend({
  included: z.literal(true).catch(true)
});

export type BulletProposal = z.infer<typeof BulletProposalSchema>;
export type ExperienceProposal = z.infer<typeof ExperienceProposalSchema>;
export type ProjectProposal = z.infer<typeof ProjectProposalSchema>;
export type SkillCategoryProposal = z.infer<typeof SkillCategoryProposalSchema>;
export type SummaryProposal = z.infer<typeof SummaryProposalSchema>;
export type HeadlineProposal = z.infer<typeof HeadlineProposalSchema>;

export const ResumeEditsSchema = z.object({
  /**
   * `headline` here is legacy: plans made before the headline proposal stored the
   * per-application headline as a basics edit. `withPlanHeadline` moves it into
   * the plan's `headline` item.
   */
  basics: ProfileInputSchema.omit({ summary: true }).partial().optional(),
  experiences: z
    .record(ExperienceInputSchema.omit({ bullets: true, sortOrder: true }).partial())
    .optional(),
  projects: z
    .record(ProjectInputSchema.omit({ bullets: true, sortOrder: true }).partial())
    .optional(),
  educations: z.record(EducationInputSchema.omit({ sortOrder: true }).partial()).optional(),
  certifications: z.record(CertificationInputSchema.omit({ sortOrder: true }).partial()).optional(),
  languages: z.record(LanguageInputSchema.omit({ sortOrder: true }).partial()).optional()
});

export type ResumeEdits = z.infer<typeof ResumeEditsSchema>;

export const TailoringPlanSchema = z.object({
  matchScore: z.number().min(0).max(100),
  requirementAssessments: z.array(RequirementAssessmentSchema).optional(),
  strengths: z.array(z.string()).default([]),
  gaps: z.array(z.string()).default([]),
  strategySummary: z.string().default(''),
  reasoningContent: z.string().optional(),
  summary: SummaryProposalSchema,
  /** Missing in plans stored before the headline proposal; see `planHeadline`. */
  headline: HeadlineProposalSchema.optional(),
  experiences: z.array(ExperienceProposalSchema).default([]),
  projects: z.array(ProjectProposalSchema).default([]),
  skillCategories: z.array(SkillCategoryProposalSchema).default([]),
  selectedEducationIds: z.array(z.string()).default([]),
  selectedCertificationIds: z.array(z.string()).default([]),
  selectedLanguageIds: z.array(z.string()).default([]),
  sectionOrder: z.array(ResumeSectionKeySchema).optional(),
  resumeEdits: ResumeEditsSchema.optional()
});

export const TailoredResumeDataSchema = z.object({
  basics: z.object({
    fullName: z.string(),
    headline: z.string().default(''),
    email: z.string().default(''),
    phone: z.string().default(''),
    location: z.string().default(''),
    linkedinUrl: z.string().default(''),
    githubUrl: z.string().default(''),
    portfolioUrl: z.string().default(''),
    summary: z.string().default('')
  }),
  experiences: z.array(
    z.object({
      id: z.string(),
      company: z.string(),
      role: z.string(),
      subtitle: z.string().optional(),
      location: z.string().default(''),
      startDate: z.string(),
      endDate: z.string().default(''),
      isCurrent: z.boolean().default(false),
      bullets: z.array(z.string())
    })
  ),
  projects: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      roleOrContext: z.string().default(''),
      url: z.string().default(''),
      repoUrl: z.string().default(''),
      techStack: z.array(z.string()).default([]),
      startDate: z.string().default(''),
      endDate: z.string().default(''),
      isCurrent: z.boolean().default(false),
      bullets: z.array(z.string())
    })
  ),
  educations: z.array(
    z.object({
      id: z.string(),
      institution: z.string(),
      degree: z.string(),
      fieldOfStudy: z.string().default(''),
      startDate: z.string().default(''),
      endDate: z.string().default('')
    })
  ),
  skillCategories: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      skills: z.array(z.string())
    })
  ),
  certifications: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      issuer: z.string().default(''),
      issueDate: z.string().default(''),
      url: z.string().default('')
    })
  ),
  languages: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      proficiency: z.string()
    })
  )
});

export type TailoringPlan = z.infer<typeof TailoringPlanSchema>;
export type TailoredResumeData = z.infer<typeof TailoredResumeDataSchema>;
