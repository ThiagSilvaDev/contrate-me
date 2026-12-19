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
