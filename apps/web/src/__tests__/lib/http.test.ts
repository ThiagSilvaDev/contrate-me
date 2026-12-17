import { afterEach, describe, expect, it, vi } from 'vitest';
import { HealthResponseSchema } from '@contrate-me/shared';
import { ApiError, openStream, request, toApiError } from '../../lib/api/http.js';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('API client', () => {
  it('reads the error body through its schema and falls back on anything else', () => {
    expect(toApiError(409, { error: 'Conflito', code: 'BUSY' })).toMatchObject({
      message: 'Conflito',
      status: 409,
      code: 'BUSY'
    });
    expect(toApiError(500, { message: 'not our shape' })).toMatchObject({
      message: 'Erro HTTP 500',
      code: undefined
    });
    expect(toApiError(502, null).message).toBe('Erro HTTP 502');
  });

  it('returns a body that matches its schema', async () => {
    const body = { ok: true, database: { ok: true }, pdfExport: { ok: true } };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(body));
    const parsed = HealthResponseSchema.safeParse(body);
    // Keep the fixture honest: it must be a valid health response.
    expect(parsed.success).toBe(true);
    await expect(request('/api/health', undefined, HealthResponseSchema)).resolves.toEqual(body);
  });

  it('fails loudly in tests when a body drifts from its schema', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ unexpected: true }));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(request('/api/health', undefined, HealthResponseSchema)).rejects.toThrow(
      'Response of /api/health does not match its schema'
    );
    expect(logged).toHaveBeenCalled();
  });

  it('turns a failed stream request into an ApiError, like a JSON request', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ error: 'Turno não encontrado.' }, 404));
    const error = await openStream('/api/chat/turns/x/events').catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, message: 'Turno não encontrado.' });
  });

  it('reports an unreachable server with the offline message', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(request('/api/health')).rejects.toMatchObject({ status: 0, code: 'OFFLINE' });
  });
});
