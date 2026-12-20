import { z } from 'zod';
import { DEFAULT_RESUME_SECTION_ORDER, ResumeSectionKeySchema } from '../domain/resume-sections.js';
import { AiModelSchema, AiProviderSchema, ReasoningEffortSchema } from './ai-model.js';

export const TargetPagesSchema = z.union([z.literal(1), z.literal(2)]).nullable();
export const MonthlyBudgetUsdSchema = z.number().positive().max(10_000).nullable();

/** Where one provider's key comes from; the key itself is never returned. */
export const ApiKeyStatusSchema = z.object({
  source: z.enum(['database', 'env', 'none']),
  masked: z.string().nullable()
});

export const SettingsResponseSchema = z.object({
  defaultModel: AiModelSchema,
  defaultReasoning: ReasoningEffortSchema,
  defaultSectionOrder: z.array(ResumeSectionKeySchema).default(DEFAULT_RESUME_SECTION_ORDER),
  /** Length the AI proposal aims for; null means no target. */
  targetPages: TargetPagesSchema,
  /** Optional monthly AI spend cap in USD; null means no budget. */
  monthlyBudgetUsd: MonthlyBudgetUsdSchema.default(null),
  apiKeys: z.object({ deepseek: ApiKeyStatusSchema, openai: ApiKeyStatusSchema })
});

export const UpdateSettingsInputSchema = z.object({
  defaultModel: AiModelSchema.optional(),
  defaultReasoning: ReasoningEffortSchema.optional(),
  defaultSectionOrder: z.array(ResumeSectionKeySchema).optional(),
  targetPages: TargetPagesSchema.optional(),
  monthlyBudgetUsd: MonthlyBudgetUsdSchema.optional(),
  deepseekApiKey: z.string().trim().optional(),
  openaiApiKey: z.string().trim().optional(),
  /** Removes this provider's key from the database; a key in `.env` stays. */
  clearStoredApiKey: AiProviderSchema.optional()
});

export const HealthResponseSchema = z.object({
  ok: z.boolean(),
  database: z.object({ ok: z.boolean() }),
  pdfExport: z.object({ ok: z.boolean(), version: z.string().optional() })
});

export type ApiKeyStatus = z.infer<typeof ApiKeyStatusSchema>;
export type SettingsResponse = z.infer<typeof SettingsResponseSchema>;
export type UpdateSettingsInput = z.infer<typeof UpdateSettingsInputSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
