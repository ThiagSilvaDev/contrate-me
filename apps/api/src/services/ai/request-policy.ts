import type { AiProviderErrorKind } from '@contrate-me/shared';

/** Limits of one provider request. */
export interface AiRequestLimits {
  /** Per-request timeout, combined with the chat turn's stop signal. */
  timeoutMs: number;
  /** App-level transport retries of a rate_limit, server, network, or timeout failure. */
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

/** Initial delay (ms) for exponential backoff when the provider sends no retry-after header. */
export const DEFAULT_TRANSPORT_RETRY_BASE_MS = 500;
/** Upper bound (ms) on any single transport retry wait, including provider retry-after headers. */
export const MAX_TRANSPORT_RETRY_DELAY_MS = 60_000;

const RETRYABLE_TRANSPORT_KINDS: ReadonlySet<AiProviderErrorKind> = new Set([
  'rate_limit',
  'server',
  'network',
  'timeout'
]);

/** Whether a classified provider error should be retried at the transport layer. */
export function isRetryableTransportError(kind: AiProviderErrorKind): boolean {
  return RETRYABLE_TRANSPORT_KINDS.has(kind);
}

function readHeader(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== 'object') return undefined;
  if (typeof (headers as Headers).get === 'function') {
    const value = (headers as Headers).get(name);
    return value ?? undefined;
  }
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
    if (key.toLowerCase() === target && typeof value === 'string') return value;
  }
  return undefined;
}

/** Parses `retry-after-ms` or `retry-after` (seconds or HTTP-date) from an SDK error, if present. */
export function retryAfterDelayMs(err: unknown, nowMs = Date.now()): number | undefined {
  const headers = (err as { headers?: unknown } | null)?.headers;
  const msHeader = readHeader(headers, 'retry-after-ms')?.trim();
  if (msHeader && /^\d+(?:\.\d+)?$/.test(msHeader)) {
    return Math.min(MAX_TRANSPORT_RETRY_DELAY_MS, Math.max(0, Math.round(Number(msHeader))));
  }
  const raw = readHeader(headers, 'retry-after')?.trim();
  if (!raw) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    return Math.min(MAX_TRANSPORT_RETRY_DELAY_MS, Math.max(0, Math.round(Number(raw) * 1000)));
  }
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) {
    return Math.min(MAX_TRANSPORT_RETRY_DELAY_MS, Math.max(0, parsed - nowMs));
  }
  return undefined;
}

/** Delay (ms) before transport retry `retryIndex` (0-based), honoring `retry-after` when present. */
export function transportRetryDelayMs(
  retryIndex: number,
  err: unknown,
  baseDelayMs = DEFAULT_TRANSPORT_RETRY_BASE_MS
): number {
  const headerDelay = retryAfterDelayMs(err);
  if (headerDelay !== undefined) return headerDelay;
  return Math.min(MAX_TRANSPORT_RETRY_DELAY_MS, baseDelayMs * 2 ** retryIndex);
}
