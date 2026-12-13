import { z } from 'zod';
import { DEFAULT_RESUME_SECTION_ORDER, ResumeSectionKeySchema } from '../domain/resume-sections.js';
import { DeepSeekModelSchema, ReasoningEffortSchema } from './ai-model.js';

export const TargetPagesSchema = z.union([z.literal(1), z.literal(2)]).nullable();

export const SettingsResponseSchema = z.object({
  defaultModel: DeepSeekModelSchema,
  defaultReasoning: ReasoningEffortSchema,
  defaultSectionOrder: z.array(ResumeSectionKeySchema).default(DEFAULT_RESUME_SECTION_ORDER),
  /** Length the AI proposal aims for; null means no target. */
  targetPages: TargetPagesSchema,
  hasApiKey: z.boolean(),
  apiKeySource: z.enum(['database', 'env', 'none']),
  maskedApiKey: z.string().nullable(),
  deepseekBaseUrl: z.string()
});

export const UpdateSettingsInputSchema = z.object({
  defaultModel: DeepSeekModelSchema.optional(),
  defaultReasoning: ReasoningEffortSchema.optional(),
  defaultSectionOrder: z.array(ResumeSectionKeySchema).optional(),
  targetPages: TargetPagesSchema.optional(),
  deepseekApiKey: z.string().trim().optional(),
  clearStoredApiKey: z.boolean().optional()
});

export const HealthResponseSchema = z.object({
  ok: z.boolean(),
  database: z.object({ ok: z.boolean() }),
  pdfExport: z.object({ ok: z.boolean(), version: z.string().optional() })
});

export type SettingsResponse = z.infer<typeof SettingsResponseSchema>;
export type UpdateSettingsInput = z.infer<typeof UpdateSettingsInputSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
