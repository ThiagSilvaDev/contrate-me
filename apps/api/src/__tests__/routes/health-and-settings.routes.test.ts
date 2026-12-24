import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_RESUME_SECTION_ORDER,
  type ResumeSectionKey,
  type SettingsResponse
} from '@vitfolio/shared';
import { HealthService } from '../../services/health-service.js';
import { createTestApp, type TestAppContext } from '../test-helpers.js';

describe('Health and settings routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  it('reports healthy status via GET /api/health', async () => {
    const healthRes = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.json()).toMatchObject({ ok: true, database: { ok: true } });
  });

  it('answers 503 while the database does not respond', async () => {
    const pdfHealth = async () => ({ ok: true });
    const down = new HealthService({ db: ctx.db, pdfHealth });
    vi.spyOn(ctx.db, '$queryRaw').mockRejectedValue(new Error('down'));
    expect(await down.health()).toMatchObject({ ok: false, database: { ok: false } });
    const res = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(503);

    vi.spyOn(ctx.db, '$queryRaw').mockReturnValue(new Promise(() => {}) as never);
    const stuck = new HealthService({ db: ctx.db, pdfHealth, databaseTimeoutMs: 10 });
    expect(await stuck.health()).toMatchObject({ ok: false });
  });

  it('answers an unreadable JSON body with the error shape', async () => {
    const res = await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      headers: { 'content-type': 'application/json' },
      payload: '{"defaultModel":'
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'Requisição inválida.', code: expect.any(String) });
  });

  it('refuses a body larger than anything the app sends, before reading its content', async () => {
    const items = (count: number) => ({
      rawJobText: 'Vaga',
      instructionSkillIds: Array.from({ length: count }, () => 0)
    });
    const send = (payload: object) =>
      ctx.app.inject({ method: 'POST', url: '/api/applications', payload });

    const res = await send(items(300_000));
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({ error: 'O conteúdo enviado é grande demais.' });
    // The longest job text fits, even with characters of three bytes.
    expect((await send({ rawJobText: '界'.repeat(20_000) })).statusCode).toBe(201);
  });

  it('updates defaultModel and defaultReasoning via PUT /api/settings', async () => {
    const initial = await ctx.app.inject({ method: 'GET', url: '/api/settings' });
    expect(initial.json()).toMatchObject({
      defaultModel: 'deepseek-flash',
      defaultReasoning: 'off'
    });

    const settingsRes = await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { defaultModel: 'deepseek-flash', defaultReasoning: 'high' }
    });
    expect(settingsRes.statusCode).toBe(200);
    expect(settingsRes.json()).toMatchObject({
      defaultModel: 'deepseek-flash',
      defaultReasoning: 'high'
    });

    const legacyRes = await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { defaultModel: 'deepseek-chat' }
    });
    expect(legacyRes.json().defaultModel).toBe('deepseek-flash');

    // The dropped Pro model maps to Flash with high thinking.
    const proRes = await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { defaultModel: 'deepseek-v4-pro' }
    });
    expect(proRes.json()).toMatchObject({ defaultModel: 'deepseek-flash' });
  });

  it('keeps the default thinking level within what the model offers', async () => {
    const put = async (payload: object) =>
      (await ctx.app.inject({ method: 'PUT', url: '/api/settings', payload })).json();
    expect(await put({ defaultModel: 'gpt-6.2-sol' })).toMatchObject({
      defaultModel: 'gpt-6.2-sol',
      defaultReasoning: 'medium'
    });
    expect(await put({ defaultModel: 'auto' })).toMatchObject({
      defaultModel: 'auto',
      defaultReasoning: 'off'
    });
    await put({ defaultModel: 'gpt-6.2-sol' });
    expect(await put({ defaultReasoning: 'max' })).toMatchObject({ defaultReasoning: 'high' });
    expect(await put({ defaultModel: 'deepseek-flash', defaultReasoning: 'medium' })).toMatchObject(
      { defaultModel: 'deepseek-flash', defaultReasoning: 'high' }
    );
  });

  it('persists and normalizes defaultSectionOrder via PUT and GET /api/settings', async () => {
    const initialRes = await ctx.app.inject({ method: 'GET', url: '/api/settings' });
    expect(initialRes.statusCode).toBe(200);
    expect(initialRes.json().defaultSectionOrder).toEqual(DEFAULT_RESUME_SECTION_ORDER);

    const updateRes = await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: {
        defaultSectionOrder: ['educations', 'projects', 'educations']
      }
    });
    expect(updateRes.statusCode).toBe(200);
    const expectedNormalized: ResumeSectionKey[] = [
      'educations',
      'projects',
      'summary',
      'experiences',
      'skills',
      'certifications'
    ];
    expect(updateRes.json().defaultSectionOrder).toEqual(expectedNormalized);

    const fetchedRes = await ctx.app.inject({ method: 'GET', url: '/api/settings' });
    expect(fetchedRes.statusCode).toBe(200);
    expect(fetchedRes.json().defaultSectionOrder).toEqual(expectedNormalized);
  });

  it('defaults the target length to two pages and stores a cleared target', async () => {
    const initial = await ctx.app.inject({ method: 'GET', url: '/api/settings' });
    expect(initial.json().targetPages).toBe(2);

    for (const targetPages of [null, 1]) {
      const updated = await ctx.app.inject({
        method: 'PUT',
        url: '/api/settings',
        payload: { targetPages }
      });
      expect(updated.statusCode).toBe(200);
      const fetched = await ctx.app.inject({ method: 'GET', url: '/api/settings' });
      expect(fetched.json().targetPages).toBe(targetPages);
    }

    const invalid = await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { targetPages: 3 }
    });
    expect(invalid.statusCode).toBe(400);
  });

  describe('welcome and first steps', () => {
    const read = async (client = ctx.app): Promise<SettingsResponse> =>
      (await client.inject({ method: 'GET', url: '/api/settings' })).json();
    const put = async (payload: object, client = ctx.app) =>
      await client.inject({ method: 'PUT', url: '/api/settings', payload });
    const seen = ({ welcomeSeenAt, firstStepsDismissedAt }: SettingsResponse) => ({
      welcomeSeenAt,
      firstStepsDismissedAt
    });
    const NEVER = { welcomeSeenAt: null, firstStepsDismissedAt: null };

    it('records each one when it happens and keeps both when a preference changes', async () => {
      const start = Date.now();
      expect(seen(await read())).toEqual(NEVER);

      const first = await put({ welcomeSeen: true });
      expect(first.statusCode).toBe(200);
      const { welcomeSeenAt, firstStepsDismissedAt } = first.json<SettingsResponse>();
      expect(Date.parse(welcomeSeenAt!)).toBeGreaterThanOrEqual(start);
      expect(firstStepsDismissedAt).toBeNull();

      const both = seen((await put({ firstStepsDismissed: true })).json());
      expect(both).toEqual({ welcomeSeenAt, firstStepsDismissedAt: expect.any(String) });

      await put({ targetPages: 1, defaultModel: 'auto', defaultSectionOrder: ['projects'] });
      await put({ welcomeSeenAt: null, firstStepsDismissedAt: null });
      const after = await read();
      expect(seen(after)).toEqual(both);
      expect(after).toMatchObject({ targetPages: 1, defaultModel: 'auto' });
    });

    it('belongs to one person and leaves their preferences alone', async () => {
      const ana = await ctx.signInAs('ana@exemplo.com');
      await put({ targetPages: 1 }, ana);
      await put({ welcomeSeen: true, firstStepsDismissed: true });
      expect(seen(await read(ana))).toEqual(NEVER);

      await put({ welcomeSeen: true }, ana);
      expect(await read(ana)).toMatchObject({
        targetPages: 1,
        welcomeSeenAt: expect.any(String),
        firstStepsDismissedAt: null
      });
    });

    it('refuses anyone without a session and any other value', async () => {
      const request = {
        method: 'PUT',
        url: '/api/settings',
        payload: { welcomeSeen: true }
      } as const;
      const anonymous = await ctx.server.inject({
        ...request,
        headers: { origin: ctx.app.headers.origin }
      });
      expect(anonymous.statusCode).toBe(401);
      expect((await put({ welcomeSeen: false })).statusCode).toBe(400);
      expect(seen(await read())).toEqual(NEVER);
    });
  });

  it('tells which providers work without showing their keys, and ignores admin fields', async () => {
    const res = await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { targetPages: 1, openaiApiKey: 'sk-proj-secret-1234', monthlyBudgetUsd: 1 }
    });
    expect(res.json()).toMatchObject({
      targetPages: 1,
      monthlyLimitUsd: null,
      providers: { deepseek: true, openai: false }
    });
    expect(res.body).not.toMatch(/sk-|apiKeys|monthlyBudgetUsd/);
  });
});
