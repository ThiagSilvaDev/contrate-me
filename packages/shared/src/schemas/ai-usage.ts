import { z } from 'zod';
import {
  AiModelIdSchema,
  AiProviderSchema,
  AiStepSchema,
  ReasoningEffortSchema
} from './ai-model.js';

/** How one provider model call ended. */
export const AI_CALL_OUTCOMES = ['accepted', 'retried', 'failed', 'aborted'] as const;
export type AiCallOutcome = (typeof AI_CALL_OUTCOMES)[number];
export const AiCallOutcomeSchema = z.enum(AI_CALL_OUTCOMES);

/** Why an attempt was not good enough and the model is asked again (or the step fails). */
export const RETRY_REASONS = [
  'truncated',
  'empty',
  'invalid_json',
  'schema',
  'rejected_rewrites',
  'no_changes',
  'unsupported_numbers'
] as const;
export type RetryReason = (typeof RETRY_REASONS)[number];
export const RetryReasonSchema = z.enum(RETRY_REASONS);

/** Why a provider request failed, in the terms the user can act on. */
export const AI_PROVIDER_ERROR_KINDS = [
  'auth',
  'quota',
  'rate_limit',
  'timeout',
  'server',
  'network',
  'rejected'
] as const;
export type AiProviderErrorKind = (typeof AI_PROVIDER_ERROR_KINDS)[number];
export const AiProviderErrorKindSchema = z.enum(AI_PROVIDER_ERROR_KINDS);

/** Why the evidence guard discarded a proposed rewrite. */
export const REWRITE_REJECTION_REASONS = ['evidence', 'number', 'term', 'length'] as const;
export type RewriteRejectionReason = (typeof REWRITE_REJECTION_REASONS)[number];
export const RewriteRejectionReasonSchema = z.enum(REWRITE_REJECTION_REASONS);

export const AiCallRejectionsSchema = z.record(
  RewriteRejectionReasonSchema,
  z.number().int().nonnegative()
);
export type AiCallRejections = z.infer<typeof AiCallRejectionsSchema>;

/** Stored metadata for one model call. Never holds prompt, résumé, job, or answer text. */
export const AiCallRecordSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  applicationId: z.string().nullable(),
  chatMessageId: z.string().nullable(),
  step: AiStepSchema,
  provider: AiProviderSchema,
  model: AiModelIdSchema,
  reasoning: ReasoningEffortSchema,
  attempt: z.number().int().min(1),
  transportAttempt: z.number().int().min(1).default(1),
  outcome: AiCallOutcomeSchema,
  errorKind: AiProviderErrorKindSchema.nullable(),
  httpStatus: z.number().int().nullable(),
  durationMs: z.number().int().nonnegative(),
  promptTokens: z.number().int().nonnegative().nullable(),
  cachedTokens: z.number().int().nonnegative().nullable(),
  cacheMissTokens: z.number().int().nonnegative().nullable(),
  completionTokens: z.number().int().nonnegative().nullable(),
  reasoningTokens: z.number().int().nonnegative().nullable(),
  retryReason: RetryReasonSchema.nullable(),
  schemaIssues: z.string().nullable(),
  rejections: AiCallRejectionsSchema.nullable(),
  estCostMicros: z.number().int().nonnegative().nullable()
});

export type AiCallRecord = z.infer<typeof AiCallRecordSchema>;

export const USAGE_GROUP_BY = ['model', 'step', 'application', 'day'] as const;
export type UsageGroupBy = (typeof USAGE_GROUP_BY)[number];
export const UsageGroupBySchema = z.enum(USAGE_GROUP_BY);

const ISO_DATE_OR_DATETIME =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/;

const UsageDateParamSchema = z
  .string()
  .trim()
  .refine((value) => ISO_DATE_OR_DATETIME.test(value) && !Number.isNaN(Date.parse(value)), {
    message: 'Data inválida. Use formato ISO (AAAA-MM-DD ou timestamp ISO).'
  });

export const UsageQuerySchema = z
  .object({
    from: UsageDateParamSchema.optional(),
    to: UsageDateParamSchema.optional(),
    groupBy: UsageGroupBySchema.default('model')
  })
  .refine(
    ({ from, to }) => {
      if (!from || !to) return true;
      const fromMs = Date.parse(from.length === 10 ? `${from}T00:00:00.000Z` : from);
      const toMs = Date.parse(to.length === 10 ? `${to}T23:59:59.999Z` : to);
      return fromMs <= toMs;
    },
    {
      message: 'A data inicial deve ser anterior ou igual à data final.',
      path: ['from']
    }
  );
export type UsageQuery = z.infer<typeof UsageQuerySchema>;

export const UsageTotalsSchema = z.object({
  calls: z.number().int().nonnegative(),
  failedCalls: z.number().int().nonnegative(),
  abortedCalls: z.number().int().nonnegative(),
  retriedCalls: z.number().int().nonnegative(),
  promptTokens: z.number().int().nonnegative(),
  cachedTokens: z.number().int().nonnegative(),
  completionTokens: z.number().int().nonnegative(),
  reasoningTokens: z.number().int().nonnegative(),
  estCostMicros: z.number().int().nonnegative(),
  estCostUsd: z.number().nonnegative()
});
export type UsageTotals = z.infer<typeof UsageTotalsSchema>;

export const UsageRowSchema = UsageTotalsSchema.extend({
  key: z.string()
});
export type UsageRow = z.infer<typeof UsageRowSchema>;

export const UsageQualityRowSchema = z.object({
  step: AiStepSchema,
  model: AiModelIdSchema,
  calls: z.number().int().nonnegative(),
  retriedCalls: z.number().int().nonnegative(),
  invalidJsonCalls: z.number().int().nonnegative(),
  retryRate: z.number().min(0).max(1),
  invalidJsonRate: z.number().min(0).max(1),
  rejections: AiCallRejectionsSchema
});
export type UsageQualityRow = z.infer<typeof UsageQualityRowSchema>;

export const UsageSummarySchema = z.object({
  from: z.string().nullable(),
  to: z.string().nullable(),
  groupBy: UsageGroupBySchema,
  totals: UsageTotalsSchema,
  rows: z.array(UsageRowSchema),
  /** Present when `groupBy` is `'step'`: retry, invalid-JSON, and guard rejection metrics. */
  quality: z.array(UsageQualityRowSchema).optional(),
  pricingAsOf: z.string()
});
export type UsageSummary = z.infer<typeof UsageSummarySchema>;

export const ApplicationUsageSummarySchema = z.object({
  applicationId: z.string(),
  totals: UsageTotalsSchema,
  rows: z.array(UsageRowSchema),
  pricingAsOf: z.string()
});
export type ApplicationUsageSummary = z.infer<typeof ApplicationUsageSummarySchema>;
