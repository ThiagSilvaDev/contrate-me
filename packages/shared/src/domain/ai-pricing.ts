import type { AiModel } from '../schemas/ai-model.js';

export const MICROS_PER_USD = 1_000_000;

export interface ModelPricing {
  /** USD per 1 million uncached input tokens. */
  inputPerM: number;
  /** USD per 1 million cached input tokens. */
  cachedInputPerM: number;
  /** USD per 1 million output tokens (including thinking/reasoning tokens). */
  outputPerM: number;
  /** ISO calendar date (YYYY-MM-DD) when these prices were verified. */
  asOf: string;
}

/**
 * Estimated per-million USD prices per model.
 *
 * DeepSeek Flash uses peak rates (conservative flat estimate); GPT-6.2 Sol uses
 * standard short-context rates (<= 272K input tokens). All costs computed from
 * this table are estimates.
 */
export const MODEL_PRICING: Readonly<Record<AiModel, ModelPricing>> = {
  'deepseek-flash': {
    inputPerM: 0.3,
    cachedInputPerM: 0.006,
    outputPerM: 1.2,
    asOf: '2026-12-19'
  },
  'gpt-6.2-sol': {
    inputPerM: 2.0,
    cachedInputPerM: 0.1,
    outputPerM: 10.0,
    asOf: '2026-12-19'
  }
};

export interface AiTokenCounts {
  promptTokens?: number | null;
  cachedTokens?: number | null;
  cacheMissTokens?: number | null;
  completionTokens?: number | null;
  reasoningTokens?: number | null;
}

/**
 * Estimates the cost of one model call in integer micro-dollars (1 USD = 1,000,000 micros).
 *
 * - Returns `null` when the provider reported no token usage at all.
 * - Uncached input uses `cacheMissTokens` when reported (DeepSeek), or derives
 *   `max(0, promptTokens - cachedTokens)` when the provider omits misses (OpenAI).
 * - Thinking/reasoning tokens are billed at the output rate. Since OpenAI and DeepSeek
 *   already include `reasoningTokens` inside `completionTokens`, we take the larger of
 *   the two so thinking tokens are never double-counted or dropped.
 */
export function estimateCostMicros(model: AiModel, tokens: AiTokenCounts): number | null {
  const hasUsage =
    tokens.promptTokens != null ||
    tokens.cachedTokens != null ||
    tokens.cacheMissTokens != null ||
    tokens.completionTokens != null ||
    tokens.reasoningTokens != null;
  if (!hasUsage) return null;

  const price = MODEL_PRICING[model];
  const cached = Math.max(0, tokens.cachedTokens ?? 0);
  const uncached =
    tokens.cacheMissTokens != null
      ? Math.max(0, tokens.cacheMissTokens)
      : Math.max(0, (tokens.promptTokens ?? 0) - cached);
  const output = Math.max(0, tokens.completionTokens ?? 0, tokens.reasoningTokens ?? 0);

  // USD per 1M tokens equals micro-dollars per single token.
  return Math.round(
    uncached * price.inputPerM + cached * price.cachedInputPerM + output * price.outputPerM
  );
}
