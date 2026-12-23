import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AI_REQUEST_POLICY,
  isRetryableTransportError,
  MAX_TRANSPORT_RETRY_DELAY_MS,
  resolveRequestPolicy,
  retryAfterDelayMs,
  transportRetryDelayMs
} from '../../services/ai/request-policy.js';

const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);
const withHeaders = (headers: unknown) => ({ headers });

describe('resolveRequestPolicy', () => {
  it('keeps the defaults for what the environment leaves out', () => {
    expect(resolveRequestPolicy()).toEqual(DEFAULT_AI_REQUEST_POLICY);
    expect(resolveRequestPolicy({ directTimeoutMs: 5_000 })).toEqual({
      ...DEFAULT_AI_REQUEST_POLICY,
      direct: { ...DEFAULT_AI_REQUEST_POLICY.direct, timeoutMs: 5_000 }
    });
  });

  it('never retries a step that thinks more than once, since each try can take minutes', () => {
    const policy = resolveRequestPolicy({ maxRetries: 5, thinkingTimeoutMs: 1_000 });
    expect(policy.direct.maxRetries).toBe(5);
    expect(policy.thinking).toEqual({ timeoutMs: 1_000, maxRetries: 1 });
    expect(resolveRequestPolicy({ maxRetries: 0 }).thinking.maxRetries).toBe(0);
  });

  it('always makes at least one attempt', () => {
    expect(resolveRequestPolicy({ maxAttempts: 0 }).maxAttempts).toBe(1);
    expect(resolveRequestPolicy({ maxAttempts: 3 }).maxAttempts).toBe(3);
  });
});

describe('isRetryableTransportError', () => {
  it('retries what may pass by itself, never a key or an account problem', () => {
    const retried = ['rate_limit', 'server', 'network', 'timeout'] as const;
    expect(retried.filter(isRetryableTransportError)).toEqual(retried);
    const final = ['auth', 'quota', 'rejected'] as const;
    expect(final.filter((kind) => isRetryableTransportError(kind))).toEqual([]);
  });
});

describe('retryAfterDelayMs', () => {
  it.each([
    ['milliseconds', { 'retry-after-ms': '1500' }, 1500],
    ['seconds', { 'retry-after': '2' }, 2000],
    ['a fraction of a second', { 'retry-after': ' 0.25 ' }, 250],
    ['a date', { 'retry-after': new Date(NOW + 3_000).toUTCString() }, 3000],
    ['a date in the past', { 'retry-after': new Date(NOW - 9_000).toUTCString() }, 0],
    ['headers in any case', { 'Retry-After': '1' }, 1000]
  ])('reads %s', (_name, headers, expected) => {
    expect(retryAfterDelayMs(withHeaders(headers), NOW)).toBe(expected);
    // The SDK gives a Headers object; other clients a plain one.
    expect(retryAfterDelayMs(withHeaders(new Headers(headers as never)), NOW)).toBe(expected);
  });

  it('prefers milliseconds, and falls back to seconds when they are unreadable', () => {
    const both = (ms: string) => withHeaders({ 'retry-after-ms': ms, 'retry-after': '9' });
    expect(retryAfterDelayMs(both('100'), NOW)).toBe(100);
    expect(retryAfterDelayMs(both('soon'), NOW)).toBe(9000);
  });

  it('never waits longer than the limit, whatever the provider asks', () => {
    const hour = new Date(NOW + 3_600_000).toUTCString();
    for (const headers of [
      { 'retry-after-ms': '3600000' },
      { 'retry-after': '3600' },
      { 'retry-after': hour }
    ]) {
      expect(retryAfterDelayMs(withHeaders(headers), NOW)).toBe(MAX_TRANSPORT_RETRY_DELAY_MS);
    }
  });

  it.each([
    ['no error', null],
    ['no headers', new Error('failed')],
    ['headers that are not an object', withHeaders('retry-after: 1')],
    ['no such header', withHeaders({ date: 'today' })],
    ['a value that is not text', withHeaders({ 'retry-after': 5 })],
    ['an unreadable value', withHeaders({ 'retry-after': 'later' })]
  ])('says nothing with %s', (_name, err) => {
    expect(retryAfterDelayMs(err, NOW)).toBeUndefined();
  });
});

describe('transportRetryDelayMs', () => {
  it('doubles the wait of each retry up to the limit', () => {
    const waits = [0, 1, 2, 10].map((retry) => transportRetryDelayMs(retry, new Error('x')));
    expect(waits).toEqual([500, 1000, 2000, MAX_TRANSPORT_RETRY_DELAY_MS]);
  });

  it('waits what the provider asks instead, even nothing', () => {
    expect(transportRetryDelayMs(3, withHeaders({ 'retry-after': '1' }))).toBe(1000);
    expect(transportRetryDelayMs(3, withHeaders({ 'retry-after': '0' }))).toBe(0);
  });
});
