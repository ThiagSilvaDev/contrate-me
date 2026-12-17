/** Limits of one provider request. */
export interface AiRequestLimits {
  /** Per-request timeout, combined with the chat turn's stop signal. */
  timeoutMs: number;
  /** SDK retries of a lost connection, 408, 409, 429 or 5xx answer, with backoff. */
  maxRetries: number;
}

/** How long and how often the AI client tries a step. */
export interface AiRequestPolicy {
  /** Steps that answer directly. */
  direct: AiRequestLimits;
  /** Steps that think first, which can take minutes on a large proposal. */
  thinking: AiRequestLimits;
  /** Model calls per step, counting the corrective retry of an unusable or rejected answer. */
  maxAttempts: number;
}

/**
 * Explicit limits instead of the SDK defaults (10 minutes and 2 retries for every call),
 * so a stuck request fails in bounded time with a timeout the user can read.
 */
export const DEFAULT_AI_REQUEST_POLICY: AiRequestPolicy = {
  direct: { timeoutMs: 120_000, maxRetries: 2 },
  thinking: { timeoutMs: 360_000, maxRetries: 1 },
  maxAttempts: 2
};

/** Overrides read from the environment; any field left out keeps its default. */
export interface AiRequestPolicyOverrides {
  directTimeoutMs?: number;
  thinkingTimeoutMs?: number;
  maxRetries?: number;
  maxAttempts?: number;
}

export function resolveRequestPolicy(overrides: AiRequestPolicyOverrides = {}): AiRequestPolicy {
  const base = DEFAULT_AI_REQUEST_POLICY;
  return {
    direct: {
      timeoutMs: overrides.directTimeoutMs ?? base.direct.timeoutMs,
      maxRetries: overrides.maxRetries ?? base.direct.maxRetries
    },
    thinking: {
      timeoutMs: overrides.thinkingTimeoutMs ?? base.thinking.timeoutMs,
      // Never above the default: each thinking retry can wait the full thinking timeout.
      maxRetries: Math.min(
        overrides.maxRetries ?? base.thinking.maxRetries,
        base.thinking.maxRetries
      )
    },
    maxAttempts: Math.max(1, overrides.maxAttempts ?? base.maxAttempts)
  };
}
