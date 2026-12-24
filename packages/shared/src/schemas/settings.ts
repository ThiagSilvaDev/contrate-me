import { z } from 'zod';
import { DEFAULT_RESUME_SECTION_ORDER, ResumeSectionKeySchema } from '../domain/resume-sections.js';
import { AiModelSchema, ReasoningEffortSchema } from './ai-model.js';

export const TargetPagesSchema = z.union([z.literal(1), z.literal(2)]).nullable();
export const MonthlyBudgetUsdSchema = z.number().positive().max(10_000).nullable();

/** A user's own preferences, plus what they need to know about the app's AI setup. */
export const SettingsResponseSchema = z.object({
  defaultModel: AiModelSchema,
  defaultReasoning: ReasoningEffortSchema,
  defaultSectionOrder: z.array(ResumeSectionKeySchema).default(DEFAULT_RESUME_SECTION_ORDER),
  /** Length the AI proposal aims for; null means no target. */
  targetPages: TargetPagesSchema,
  /** The user's monthly AI limit in USD, set by an admin; null means no limit. */
  monthlyLimitUsd: MonthlyBudgetUsdSchema,
  /** Whether each provider has a key configured on the server. */
  providers: z.object({ deepseek: z.boolean(), openai: z.boolean() }),
  /** When the person finished or skipped the welcome; null until then. */
  welcomeSeenAt: z.string().nullable(),
  /** When the person dismissed the first steps on the start page; null until then. */
  firstStepsDismissedAt: z.string().nullable()
});

export const UpdateSettingsInputSchema = z.object({
  defaultModel: AiModelSchema.optional(),
  defaultReasoning: ReasoningEffortSchema.optional(),
  defaultSectionOrder: z.array(ResumeSectionKeySchema).optional(),
  targetPages: TargetPagesSchema.optional(),
  /** Records the welcome as finished or skipped now. It cannot be undone. */
  welcomeSeen: z.literal(true).optional(),
  /** Records the first steps as dismissed now. It cannot be undone. */
  firstStepsDismissed: z.literal(true).optional()
});

export const HealthResponseSchema = z.object({
  ok: z.boolean(),
  database: z.object({ ok: z.boolean() }),
  pdfExport: z.object({ ok: z.boolean(), version: z.string().optional() })
});

export type SettingsResponse = z.infer<typeof SettingsResponseSchema>;
export type UpdateSettingsInput = z.infer<typeof UpdateSettingsInputSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
