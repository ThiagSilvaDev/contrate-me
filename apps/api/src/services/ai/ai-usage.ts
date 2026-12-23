import type OpenAI from 'openai';
import type {
  AiCallOutcome,
  AiProvider,
  AiProviderErrorKind,
  AiStep,
  RetryReason,
  StepModel
} from '@contrate-me/shared';
import type { RewriteRejection } from './evidence-guard.js';
import type { CompletionRequest } from './provider-adapters.js';

export type { RetryReason };

/** What one model call cost and how it ended. Never holds prompt, résumé or answer text. */
export interface AiCallUsage {
  step: AiStep;
  provider: AiProvider;
  model: StepModel['model'];
  reasoning: StepModel['reasoning'];
  /** 1 for the first call of the step, 2 for its retry. */
  attempt: number;
  /** 1 for the first HTTP request of this attempt, 2+ for transport retries. */
  transportAttempt?: number;
  outcome: AiCallOutcome;
  errorKind?: AiProviderErrorKind;
  httpStatus?: number;
  durationMs: number;
  promptTokens?: number;
  /** Part of `promptTokens` served from the provider's prompt cache. */
  cachedTokens?: number;
  /** Part of `promptTokens` the cache missed (DeepSeek reports it; OpenAI does not). */
  cacheMissTokens?: number;
  completionTokens?: number;
  /** Part of `completionTokens` spent on thinking. */
  reasoningTokens?: number;
  /**
   * What a request that ended without an answer probably used: the provider may charge for
   * it but reports nothing. Counts only toward the estimated cost.
   */
  assumedTokens?: { promptTokens: number; completionTokens: number };
  /** Absent when the answer was accepted. */
  retryReason?: RetryReason;
  /** Paths and codes of the schema issues, when `retryReason` is `schema`. */
  schemaIssues?: string;
  /** Rewrites the evidence guard discarded, counted by reason. */
  rejections?: Partial<Record<RewriteRejection['reason'], number>>;
}

/**
 * DeepSeek reports cache hits and misses in its own fields, which the SDK types do not
 * know; OpenAI reports hits in `prompt_tokens_details.cached_tokens`.
 */
type ProviderUsage = OpenAI.CompletionUsage & {
  prompt_cache_hit_tokens?: number;
  prompt_cache_miss_tokens?: number;
};

export function tokenUsage(
  usage: OpenAI.CompletionUsage | undefined
): Pick<
  AiCallUsage,
  'promptTokens' | 'cachedTokens' | 'cacheMissTokens' | 'completionTokens' | 'reasoningTokens'
> {
  if (!usage) return {};
  return {
    promptTokens: usage.prompt_tokens,
    cachedTokens:
      usage.prompt_tokens_details?.cached_tokens ??
      (usage as ProviderUsage).prompt_cache_hit_tokens,
    cacheMissTokens: (usage as ProviderUsage).prompt_cache_miss_tokens,
    completionTokens: usage.completion_tokens,
    reasoningTokens: usage.completion_tokens_details?.reasoning_tokens
  };
}

const CHARS_PER_TOKEN = 4;
/** About as fast as the models write. */
const OUTPUT_TOKENS_PER_SECOND = 100;

/** Estimates what a request used until it was stopped or timed out. */
export function assumedTokens(
  { messages, max_tokens, max_completion_tokens }: CompletionRequest,
  durationMs: number
): NonNullable<AiCallUsage['assumedTokens']> {
  const written = Math.round((durationMs / 1000) * OUTPUT_TOKENS_PER_SECOND);
  return {
    promptTokens: Math.ceil(JSON.stringify(messages).length / CHARS_PER_TOKEN),
    completionTokens: Math.min(written, max_completion_tokens ?? max_tokens ?? written)
  };
}

export function countRejections(
  rejections: RewriteRejection[]
): NonNullable<AiCallUsage['rejections']> {
  const counts: NonNullable<AiCallUsage['rejections']> = {};
  for (const { reason } of rejections) counts[reason] = (counts[reason] ?? 0) + 1;
  return counts;
}
