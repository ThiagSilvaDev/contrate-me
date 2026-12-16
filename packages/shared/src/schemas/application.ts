import { z } from 'zod';
import { MAX_JOB_TEXT_LENGTH, MAX_SKILL_LENGTH } from '../domain/constants.js';
import {
  DEFAULT_RESUME_SECTION_ORDER,
  ResumeSectionKeySchema,
  type ResumeSectionKey
} from '../domain/resume-sections.js';

import {
  BulletInputSchema,
  CertificationInputSchema,
  EducationInputSchema,
  ExperienceInputSchema,
  LanguageInputSchema,
  ProfileInputSchema,
  ProjectInputSchema
} from './profile.js';
import type { FullProfile } from './profile.js';
import { AppliedInstructionSkillSchema, InstructionSkillIdsSchema } from './instruction-skills.js';
import { AiModelSchema, ReasoningEffortSchema, withLegacyReasoning } from './ai-model.js';

export { DEFAULT_RESUME_SECTION_ORDER, ResumeSectionKeySchema, type ResumeSectionKey };

export const DensityPresetSchema = z.enum(['normal', 'compact']);
export const ProposalDecisionSchema = z.enum(['approved', 'edited', 'original']);
export const ApplicationStatusSchema = z.enum([
  'draft',
  'analyzed',
  'reviewing',
  'generated',
  'failed'
]);

/**
 * One testable requirement of a posting. Analyses stored before requirements
 * became objects hold plain strings; they still parse, without `minYears`.
 */
export const JobRequirementItemSchema = z.preprocess(
  (value) => (typeof value === 'string' ? { text: value } : value),
  z.object({
    text: z.string(),
    /** Minimum years of experience the posting states for this requirement. */
    minYears: z
      .number()
      .positive()
      .nullish()
      .catch(undefined)
      .transform((years) => years ?? undefined)
  })
);

export const JobAnalysisSchema = z.object({
  title: z.string().min(1),
  company: z.string().default(''),
  location: z.string().default(''),
  seniority: z.string().default(''),
  summary: z.string().default(''),
  mustHaveRequirements: z.array(JobRequirementItemSchema).default([]),
  niceToHaveRequirements: z.array(JobRequirementItemSchema).default([]),
  /**
   * Knock-out and eligibility conditions (driver's license, language level,
   * mandatory degree, location, work authorization, travel, work model…). The
   * user confirms them; they never enter the fit score or the tailoring.
   */
  eligibility: z.array(z.string()).default([]),
  keywords: z.array(z.string()).default([]),
  /** Every technology the posting names; the evidence guard checks rewrites against it. */
  technologies: z.array(z.string()).default([]),
  responsibilities: z.array(z.string()).default([])
});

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

export const RefinementEntrySchema = z.object({
  instruction: z.string(),
  appliedAt: z.string(),
  note: z.string().default('')
});

const RequirementAssessmentSchema = z.object({
  text: z.string(),
  priority: z.enum(['required', 'preferred']),
  status: z.enum(['supported', 'partial', 'missing']),
  evidenceIds: z.array(z.string())
});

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

/** How the user wants the proposal to treat a requirement from the job diagnosis. */
export const RequirementFocusSchema = z.enum(['highlight', 'normal', 'ignore']);

export const FitRequirementSchema = RequirementAssessmentSchema.extend({
  id: z.string(),
  focus: RequirementFocusSchema.default('normal'),
  /** Short, user-facing explanation of the evidence found (or missing). */
  note: z.string().default('')
});

/** Requirement-by-requirement diagnosis of the Master Profile against the job. */
export const FitAssessmentSchema = z.object({
  matchScore: z.number().min(0).max(100),
  requirements: z.array(FitRequirementSchema).default([]),
  strategySummary: z.string().default(''),
  reasoningContent: z.string().optional(),
  assessedAt: z.string()
});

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
  resumeEdits: ResumeEditsSchema.optional(),
  refinementHistory: z.array(RefinementEntrySchema).default([])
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

export const CreateApplicationInputSchema = z.preprocess(
  withLegacyReasoning,
  z
    .object({
      jobUrl: z.string().trim().optional().default(''),
      rawJobText: z
        .string()
        .trim()
        .max(
          MAX_JOB_TEXT_LENGTH,
          `A descrição da vaga deve ter no máximo ${MAX_JOB_TEXT_LENGTH} caracteres.`
        )
        .optional()
        .default(''),
      model: AiModelSchema.optional(),
      reasoning: ReasoningEffortSchema.optional(),
      instructionSkillIds: InstructionSkillIdsSchema.optional()
    })
    .refine((data) => Boolean(data.jobUrl || data.rawJobText), {
      message: 'Informe uma URL de vaga ou cole o texto da descrição.'
    })
);

/** Optional per-request model choice; omitted fields fall back to the application's. */
const ModelChoiceInputSchema = z.object({
  model: AiModelSchema.optional(),
  reasoning: ReasoningEffortSchema.optional()
});

export const ProposeTailoringInputSchema = z.preprocess(
  withLegacyReasoning,
  ModelChoiceInputSchema
);

export const AssessFitInputSchema = z.preprocess(withLegacyReasoning, ModelChoiceInputSchema);

export const SaveFitFocusInputSchema = z.object({
  focus: z.record(z.string(), RequirementFocusSchema)
});

/** Upper bound of evidence questions kept per generation. */
export const MAX_EVIDENCE_QUESTIONS = 8;
export const MAX_EVIDENCE_ANSWER_LENGTH = 2000;

/**
 * The AI's proposal for turning an answer into résumé material: a bullet for an
 * experience or project, a skill for a category, or nothing when the answer does
 * not prove anything (for example a plain "não"). The user always reviews it.
 */
export const EvidenceSuggestionSchema = z.object({
  kind: z.enum(['bullet', 'skill', 'none']),
  /** Bullet or skill text; empty when kind is "none". */
  text: z.string().default(''),
  /** Experience or project id that should receive the bullet. */
  recordId: z.string().optional(),
  /** Existing skill category that should receive the skill. */
  categoryId: z.string().optional(),
  /** Short pt-BR explanation shown to the user. */
  note: z.string().default(''),
  createdAt: z.string()
});

/**
 * A question the AI asks so the candidate can add evidence the Master Profile
 * lacks. It points at a diagnosis requirement and/or a profile record (experience
 * or project) and bullet. The answer is the user's own text and only enters the
 * profile through an explicit "add to profile" action.
 */
export const EvidenceQuestionSchema = z.object({
  id: z.string(),
  requirementId: z.string().optional(),
  /** Experience or project id. */
  recordId: z.string().optional(),
  bulletId: z.string().optional(),
  /** User-facing question, in pt-BR. */
  question: z.string(),
  /** Short pt-BR reason why an answer would strengthen the résumé. */
  why: z.string().default(''),
  answer: z.string().default(''),
  /** The AI's polished version of the answer, reviewed by the user before saving. */
  suggestion: EvidenceSuggestionSchema.optional(),
  /** When the user added an answer to the Master Profile. */
  addedAt: z.string().optional(),
  /** What was added: a bullet of a record or a skill of a category. */
  addedAs: z
    .object({
      kind: z.enum(['bullet', 'skill']),
      targetId: z.string(),
      text: z.string()
    })
    .optional()
});

/** The latest generated questions of an application, with the user's answers. */
export const EvidenceQuestionSetSchema = z.object({
  questions: z.array(EvidenceQuestionSchema).default([]),
  generatedAt: z.string()
});

export const GenerateEvidenceQuestionsInputSchema = z.preprocess(
  withLegacyReasoning,
  ModelChoiceInputSchema
);

export const SaveEvidenceAnswerInputSchema = z.object({
  answer: z.string().max(MAX_EVIDENCE_ANSWER_LENGTH, 'A resposta está longa demais.')
});

/** Saves the answer and asks the AI to polish it into a bullet or a skill. */
export const PolishEvidenceAnswerInputSchema = z.preprocess(
  withLegacyReasoning,
  ModelChoiceInputSchema.extend({
    answer: z
      .string()
      .trim()
      .min(1, 'Escreva sua resposta antes de enviar.')
      .max(MAX_EVIDENCE_ANSWER_LENGTH, 'A resposta está longa demais.')
  })
);

/**
 * Adds the user's (edited) answer to the Master Profile: as a new bullet of an
 * experience or project, or as a skill of an existing category.
 */
export const AddEvidenceAnswerInputSchema = z.discriminatedUnion('target', [
  z.object({
    target: z.literal('bullet'),
    recordId: z.string().min(1),
    text: BulletInputSchema.shape.content
  }),
  z.object({
    target: z.literal('skill'),
    categoryId: z.string().min(1),
    text: z
      .string()
      .trim()
      .min(1, 'Informe a habilidade')
      .max(MAX_SKILL_LENGTH, `A habilidade deve ter no máximo ${MAX_SKILL_LENGTH} caracteres.`)
  })
]);

export const RefineTailoringInputSchema = z.preprocess(
  withLegacyReasoning,
  ModelChoiceInputSchema.extend({
    instruction: z.string().trim().min(3, 'Descreva a instrução de ajuste').max(1500),
    /** Diagnosis requirements the instruction asks to highlight. */
    requirementIds: z.array(z.string()).max(100).optional()
  })
);

export const GenerateApplicationInputSchema = z.preprocess(
  withLegacyReasoning,
  ModelChoiceInputSchema.extend({ densityPreset: DensityPresetSchema.optional() })
);

export const ApplicationOutcomeSchema = z.enum(['rejected', 'no_response', 'withdrawn']);
export const ApplicationTrackingStatusSchema = z.enum([
  'untracked',
  'submitted',
  'responded',
  'interview',
  'offer',
  ...ApplicationOutcomeSchema.options
]);
export const ApplicationTrackingInputSchema = z.object({ status: ApplicationTrackingStatusSchema });
export type ApplicationOutcome = z.infer<typeof ApplicationOutcomeSchema>;
export type ApplicationTrackingStatus = z.infer<typeof ApplicationTrackingStatusSchema>;

const ApplicationTrackingSchema = z.object({
  submittedAt: z.string().nullable(),
  respondedAt: z.string().nullable(),
  interviewAt: z.string().nullable(),
  offerAt: z.string().nullable(),
  /** Terminal result. Milestones are kept so the stage it ended at stays known. */
  outcome: ApplicationOutcomeSchema.nullable(),
  outcomeAt: z.string().nullable()
});
export type ApplicationTracking = z.infer<typeof ApplicationTrackingSchema>;

export const ApplicationSummarySchema = z.object({
  id: z.string(),
  jobUrl: z.string().nullable(),
  jobTitle: z.string(),
  companyName: z.string(),
  matchScore: z.number().nullable(),
  pageCount: z.number().nullable(),
  densityPreset: DensityPresetSchema,
  modelUsed: AiModelSchema,
  reasoningUsed: ReasoningEffortSchema,
  status: ApplicationStatusSchema,
  hasPdf: z.boolean(),
  hasDocx: z.boolean().optional(),
  tracking: ApplicationTrackingSchema,
  createdAt: z.string(),
  updatedAt: z.string()
});

const RequirementFrequencySchema = z.object({
  label: z.string(),
  evaluated: z.number(),
  required: z.number(),
  missing: z.number(),
  partial: z.number()
});

export const ApplicationAnalyticsSchema = z.object({
  applications: z.array(ApplicationSummarySchema),
  assessedApplications: z.number(),
  requirements: z.array(RequirementFrequencySchema),
  seniorities: z.array(
    z.object({
      label: z.string(),
      scored: z.number(),
      average: z.number()
    })
  )
});
export type ApplicationAnalytics = z.infer<typeof ApplicationAnalyticsSchema>;

export const ApplicationDetailSchema = ApplicationSummarySchema.extend({
  docxMatchesPlan: z.boolean().nullable().optional(),
  pdfExportError: z.string().nullable().optional(),
  pdfMatchesPlan: z.boolean().nullable().optional(),
  rawJobText: z.string(),
  jobAnalysis: JobAnalysisSchema.nullable(),
  fitAssessment: FitAssessmentSchema.nullable().optional(),
  tailoringPlan: TailoringPlanSchema.nullable(),
  tailoredData: TailoredResumeDataSchema.nullable(),
  appliedInstructionSkills: z.array(AppliedInstructionSkillSchema).optional(),
  evidenceQuestions: EvidenceQuestionSetSchema.nullable().optional()
});

export const GenerateProgressEventSchema = z.object({
  stage: z.enum(['preparing', 'rendering', 'compiling', 'completed', 'error']),
  pageCount: z.number().int().min(0).optional(),
  densityPreset: DensityPresetSchema.optional(),
  message: z.string(),
  application: ApplicationDetailSchema.optional()
});

export type DensityPreset = z.infer<typeof DensityPresetSchema>;
export type ProposalDecision = z.infer<typeof ProposalDecisionSchema>;
export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;
export type JobAnalysis = z.infer<typeof JobAnalysisSchema>;
export type JobRequirementItem = z.infer<typeof JobRequirementItemSchema>;
export type BulletProposal = z.infer<typeof BulletProposalSchema>;
export type ExperienceProposal = z.infer<typeof ExperienceProposalSchema>;
export type ProjectProposal = z.infer<typeof ProjectProposalSchema>;
export type SkillCategoryProposal = z.infer<typeof SkillCategoryProposalSchema>;
export type SummaryProposal = z.infer<typeof SummaryProposalSchema>;
export type HeadlineProposal = z.infer<typeof HeadlineProposalSchema>;
export type RequirementAssessment = z.infer<typeof RequirementAssessmentSchema>;
export type TailoringPlan = z.infer<typeof TailoringPlanSchema>;
export type RequirementFocus = z.infer<typeof RequirementFocusSchema>;
export type FitRequirement = z.infer<typeof FitRequirementSchema>;
export type FitAssessment = z.infer<typeof FitAssessmentSchema>;
export type TailoredResumeData = z.infer<typeof TailoredResumeDataSchema>;
export type ApplicationSummary = z.infer<typeof ApplicationSummarySchema>;
export type ApplicationDetail = z.infer<typeof ApplicationDetailSchema>;
export type GenerateProgressEvent = z.infer<typeof GenerateProgressEventSchema>;
export type EvidenceQuestion = z.infer<typeof EvidenceQuestionSchema>;
export type EvidenceQuestionSet = z.infer<typeof EvidenceQuestionSetSchema>;
export type EvidenceSuggestion = z.infer<typeof EvidenceSuggestionSchema>;
export type PolishEvidenceAnswerInput = z.infer<typeof PolishEvidenceAnswerInputSchema>;
export type AddEvidenceAnswerInput = z.infer<typeof AddEvidenceAnswerInputSchema>;

/** Response of adding an answer: the updated application and Master Profile. */
export interface EvidenceAnswerAddedResult {
  application: ApplicationDetail;
  profile: FullProfile;
}
