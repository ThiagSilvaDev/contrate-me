import { z } from 'zod';
import { MAX_JOB_TEXT_LENGTH } from '../domain/constants.js';
import { AppliedInstructionSkillSchema, InstructionSkillIdsSchema } from './instruction-skills.js';
import { AiModelSchema, ReasoningEffortSchema, withLegacyReasoning } from './ai-model.js';
import { FullProfileSchema } from './profile.js';
import { FitAssessmentSchema, JobAnalysisSchema } from './job-analysis.js';
import { TailoredResumeDataSchema, TailoringPlanSchema } from './plan.js';
import { EvidenceQuestionSetSchema } from './evidence.js';
import { ApplicationSourceSchema, ApplicationTrackingSchema } from './tracking.js';

export const DensityPresetSchema = z.enum(['normal', 'compact']);
export const ApplicationStatusSchema = z.enum([
  'draft',
  'analyzed',
  'reviewing',
  'generated',
  'failed'
]);
export type DensityPreset = z.infer<typeof DensityPresetSchema>;
export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;

export const CreateApplicationInputSchema = z.preprocess(
  withLegacyReasoning,
  z
    .object({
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
      instructionSkillIds: InstructionSkillIdsSchema.optional(),
      source: ApplicationSourceSchema.optional()
    })
    .refine((data) => Boolean(data.rawJobText), {
      message: 'Cole o texto da descrição da vaga.'
    })
);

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
  /** Where the user found the job; null when they did not say. */
  source: ApplicationSourceSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
});

/** A requirement the profile does not fully prove, and in how many assessed jobs. */
const RequirementGapSchema = z.object({
  label: z.string(),
  /** Jobs where the evidence is missing or only partial. */
  gaps: z.number(),
  /** How many of those jobs ask for it as a must-have. */
  required: z.number(),
  /** How many of those jobs found partial evidence. */
  partial: z.number()
});

export const ApplicationAnalyticsSchema = z.object({
  applications: z.array(ApplicationSummarySchema),
  /** Applications with at least one assessed requirement: the base of every gap count. */
  assessedApplications: z.number(),
  /** Gaps that repeat first, must-haves before the rest. */
  requirements: z.array(RequirementGapSchema),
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

export type ApplicationSummary = z.infer<typeof ApplicationSummarySchema>;
export type ApplicationDetail = z.infer<typeof ApplicationDetailSchema>;
export type GenerateProgressEvent = z.infer<typeof GenerateProgressEventSchema>;

/** Response of adding an answer: the updated application and Master Profile. */
export const EvidenceAnswerAddedResultSchema = z.object({
  application: ApplicationDetailSchema,
  profile: FullProfileSchema
});
export type EvidenceAnswerAddedResult = z.infer<typeof EvidenceAnswerAddedResultSchema>;
