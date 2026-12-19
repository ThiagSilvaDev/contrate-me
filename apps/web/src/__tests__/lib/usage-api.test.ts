import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../lib/api/index.js';

const TOTALS = {
  calls: 2,
  failedCalls: 0,
  abortedCalls: 0,
  retriedCalls: 0,
  promptTokens: 2000,
  cachedTokens: 500,
  completionTokens: 400,
  reasoningTokens: 0,
  estCostMicros: 1200,
  estCostUsd: 0.0012
};

describe('usage API client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requests /api/usage with encoded query params and validates the response', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          from: '2026-12-01T00:00:00.000Z',
          to: '2026-12-31T23:59:59.999Z',
          groupBy: 'model',
          totals: TOTALS,
          rows: [{ key: 'deepseek-flash', ...TOTALS }],
          pricingAsOf: '2026-12-19'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const summary = await api.getUsage({
      from: '2026-12-01',
      to: '2026-12-31',
      groupBy: 'model'
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/usage?from=2026-12-01&to=2026-12-31&groupBy=model',
      expect.objectContaining({ headers: {} })
    );
    expect(summary.totals.estCostMicros).toBe(1200);
  });

  it('requests /api/applications/:id/usage and validates the response', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          applicationId: 'app-1',
          totals: TOTALS,
          rows: [{ key: 'deepseek-flash', ...TOTALS }],
          pricingAsOf: '2026-12-19'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const summary = await api.getApplicationUsage('app-1');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/applications/app-1/usage',
      expect.objectContaining({ headers: {} })
    );
    expect(summary.applicationId).toBe('app-1');
    expect(summary.totals.calls).toBe(2);
  });
});
