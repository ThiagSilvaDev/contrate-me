import { z } from 'zod';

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

export type JobRequirementItem = z.infer<typeof JobRequirementItemSchema>;
export type JobAnalysis = z.infer<typeof JobAnalysisSchema>;

/** How well the profile backs one requirement, with the profile items that prove it. */
export const RequirementAssessmentSchema = z.object({
  text: z.string(),
  priority: z.enum(['required', 'preferred']),
  status: z.enum(['supported', 'partial', 'missing']),
  evidenceIds: z.array(z.string())
});

export type RequirementAssessment = z.infer<typeof RequirementAssessmentSchema>;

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

export type RequirementFocus = z.infer<typeof RequirementFocusSchema>;
export type FitRequirement = z.infer<typeof FitRequirementSchema>;
export type FitAssessment = z.infer<typeof FitAssessmentSchema>;
