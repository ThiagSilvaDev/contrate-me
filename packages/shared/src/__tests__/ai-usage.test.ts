import { describe, expect, it } from 'vitest';
import { UsageQuerySchema } from '../index.js';

describe('AI usage schemas', () => {
  it('validates usage queries and rejects inverted or malformed date ranges', () => {
    expect(UsageQuerySchema.parse({})).toEqual({ groupBy: 'model' });
    expect(
      UsageQuerySchema.parse({
        from: '2026-12-01',
        to: '2026-12-31',
        groupBy: 'day'
      })
    ).toEqual({ from: '2026-12-01', to: '2026-12-31', groupBy: 'day' });
    expect(UsageQuerySchema.safeParse({ from: '2026-12-31', to: '2026-12-01' }).success).toBe(
      false
    );
    expect(UsageQuerySchema.safeParse({ from: 'not-a-date' }).success).toBe(false);
    expect(UsageQuerySchema.safeParse({ groupBy: 'invalid' }).success).toBe(false);
  });
});
