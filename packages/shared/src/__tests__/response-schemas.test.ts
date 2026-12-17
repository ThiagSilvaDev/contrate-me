import { describe, expect, it } from 'vitest';
import {
  ApiErrorBodySchema,
  ApplicationSummaryListSchema,
  DEFAULT_API_URL,
  DEFAULT_WEB_URL,
  HealthResponseSchema,
  OkResponseSchema
} from '../index.js';

describe('response schemas', () => {
  it('reads the error body with and without a code', () => {
    expect(ApiErrorBodySchema.parse({ error: 'Falhou' })).toEqual({ error: 'Falhou' });
    expect(ApiErrorBodySchema.parse({ error: 'Falhou', code: 'OFFLINE' }).code).toBe('OFFLINE');
    expect(ApiErrorBodySchema.safeParse({ code: 'X' }).success).toBe(false);
  });

  it('reads the health body', () => {
    const body = { ok: true, database: { ok: true }, pdfExport: { ok: false } };
    expect(HealthResponseSchema.parse(body)).toEqual(body);
  });

  it('accepts only a positive acknowledgement', () => {
    expect(OkResponseSchema.safeParse({ ok: true }).success).toBe(true);
    expect(OkResponseSchema.safeParse({ ok: false }).success).toBe(false);
  });

  it('reads an empty application list', () => {
    expect(ApplicationSummaryListSchema.parse([])).toEqual([]);
  });

  it('points the default URLs at the local ports', () => {
    expect(DEFAULT_API_URL).toBe('http://127.0.0.1:3001');
    expect(DEFAULT_WEB_URL).toBe('http://localhost:5173');
  });
});
