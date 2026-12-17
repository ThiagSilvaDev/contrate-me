import { z } from 'zod';
import { MAX_JOB_TEXT_LENGTH } from '../domain/constants.js';
import { AppliedInstructionSkillSchema, InstructionSkillIdsSchema } from './instruction-skills.js';
import { AiModelSchema, ReasoningEffortSchema, withLegacyReasoning } from './ai-model.js';
import { FullProfileSchema } from './profile.js';
import { FitAssessmentSchema, JobAnalysisSchema } from './job-analysis.js';
import { TailoredResumeDataSchema, TailoringPlanSchema } from './plan.js';
import { EvidenceQuestionSetSchema } from './evidence.js';
import { ApplicationTrackingSchema } from './tracking.js';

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

export type ApplicationSummary = z.infer<typeof ApplicationSummarySchema>;
export type ApplicationDetail = z.infer<typeof ApplicationDetailSchema>;
export type GenerateProgressEvent = z.infer<typeof GenerateProgressEventSchema>;

/** Response of adding an answer: the updated application and Master Profile. */
export const EvidenceAnswerAddedResultSchema = z.object({
  application: ApplicationDetailSchema,
  profile: FullProfileSchema
});
export type EvidenceAnswerAddedResult = z.infer<typeof EvidenceAnswerAddedResultSchema>;
