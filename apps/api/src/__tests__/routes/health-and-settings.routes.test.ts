import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_RESUME_SECTION_ORDER, type ResumeSectionKey } from '@contrate-me/shared';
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

  it('stores one key per provider and never returns them', async () => {
    const put = (payload: object) =>
      ctx.app.inject({ method: 'PUT', url: '/api/settings', payload });
    const initial = await ctx.app.inject({ method: 'GET', url: '/api/settings' });
    expect(initial.json().apiKeys).toMatchObject({
      deepseek: { source: 'env' },
      openai: { source: 'none', masked: null }
    });

    const saved = await put({ openaiApiKey: 'sk-proj-secret-1234' });
    expect(saved.json().apiKeys).toMatchObject({
      deepseek: { source: 'env' },
      openai: { source: 'database', masked: 'sk-pr••••••1234' }
    });
    expect(saved.body).not.toContain('sk-proj-secret-1234');

    await put({ deepseekApiKey: 'sk-deepseek-5678' });
    const cleared = await put({ clearStoredApiKey: 'openai' });
    expect(cleared.json().apiKeys).toMatchObject({
      deepseek: { source: 'database' },
      openai: { source: 'none' }
    });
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

  it('stores, updates, and clears monthlyBudgetUsd via PUT and GET /api/settings', async () => {
    const initial = await ctx.app.inject({ method: 'GET', url: '/api/settings' });
    expect(initial.json().monthlyBudgetUsd).toBeNull();

    const saved = await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { monthlyBudgetUsd: 12.5 }
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().monthlyBudgetUsd).toBe(12.5);

    const fetched = await ctx.app.inject({ method: 'GET', url: '/api/settings' });
    expect(fetched.json().monthlyBudgetUsd).toBe(12.5);

    const cleared = await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { monthlyBudgetUsd: null }
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().monthlyBudgetUsd).toBeNull();

    const invalid = await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { monthlyBudgetUsd: 0 }
    });
    expect(invalid.statusCode).toBe(400);
  });
});
