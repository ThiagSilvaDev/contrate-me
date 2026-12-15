import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_RESUME_SECTION_ORDER, type ResumeSectionKey } from '@contrate-me/shared';
import { createTestApp, type TestAppContext } from './test-helpers.js';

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
    expect(healthRes.json().ok).toBe(true);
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
});
