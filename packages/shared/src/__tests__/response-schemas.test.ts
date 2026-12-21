import { describe, expect, it } from 'vitest';
import { ApiErrorBodySchema, OkResponseSchema } from '../index.js';

describe('response schemas', () => {
  it('reads the error body with and without a code', () => {
    expect(ApiErrorBodySchema.parse({ error: 'Falhou' })).toEqual({ error: 'Falhou' });
    expect(ApiErrorBodySchema.parse({ error: 'Falhou', code: 'OFFLINE' }).code).toBe('OFFLINE');
    expect(ApiErrorBodySchema.safeParse({ code: 'X' }).success).toBe(false);
  });

  it('accepts only a positive acknowledgement', () => {
    expect(OkResponseSchema.safeParse({ ok: true }).success).toBe(true);
    expect(OkResponseSchema.safeParse({ ok: false }).success).toBe(false);
  });
});
