import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AdminSettings, Invite } from '@contrate-me/shared';
import { insertAiCall } from '../../repositories/ai-usage-repository.js';
import { createTestApp, TEST_ADMIN_EMAIL, type TestAppContext } from '../test-helpers.js';

const GUEST = 'bruno@exemplo.com';

describe('Admin routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  it('stores one key per provider and never returns them', async () => {
    const put = (payload: object) =>
      ctx.app.inject({ method: 'PUT', url: '/api/admin/settings', payload });
    const initial = await ctx.app.inject({ method: 'GET', url: '/api/admin/settings' });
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

  it('stores, updates, and clears monthlyBudgetUsd via PUT and GET /api/admin/settings', async () => {
    const initial = await ctx.app.inject({ method: 'GET', url: '/api/admin/settings' });
    expect(initial.json().monthlyBudgetUsd).toBeNull();

    const saved = await ctx.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      payload: { monthlyBudgetUsd: 12.5 }
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().monthlyBudgetUsd).toBe(12.5);

    const fetched = await ctx.app.inject({ method: 'GET', url: '/api/admin/settings' });
    expect(fetched.json().monthlyBudgetUsd).toBe(12.5);

    const cleared = await ctx.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      payload: { monthlyBudgetUsd: null }
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().monthlyBudgetUsd).toBeNull();

    const invalid = await ctx.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      payload: { monthlyBudgetUsd: 0 }
    });
    expect(invalid.statusCode).toBe(400);
  });

  const invites = async () =>
    (await ctx.app.inject({ method: 'GET', url: '/api/admin/invites' })).json<Invite[]>();
  const invite = (payload: object) =>
    ctx.app.inject({ method: 'POST', url: '/api/admin/invites', payload });
  const change = (id: string, payload: object) =>
    ctx.app.inject({ method: 'PATCH', url: `/api/admin/invites/${id}`, payload });
  const find = (list: Invite[], email: string) => list.find((item) => item.email === email)!;

  it('invites once per address and shows who signed in and what they spent', async () => {
    const created = await invite({ email: ' Bruno@Exemplo.com ' });
    expect(created.statusCode).toBe(201);
    expect(find(created.json(), GUEST)).toMatchObject({
      role: 'member',
      status: 'pending',
      limit: { kind: 'default' },
      monthSpentUsd: 0,
      protected: false
    });
    expect((await invite({ email: GUEST })).statusCode).toBe(409);
    expect((await invite({ email: 'nada' })).json()).toMatchObject({
      error: 'Informe um e-mail válido.'
    });

    const guest = await ctx.signInAs(GUEST);
    const { id: userId } = (await guest.inject({ method: 'GET', url: '/api/session' })).json();
    await insertAiCall(ctx.db, {
      id: 'call-1',
      userId,
      createdAt: new Date().toISOString(),
      step: 'analyzeJob',
      provider: 'deepseek',
      model: 'deepseek-flash',
      reasoning: 'off',
      attempt: 1,
      outcome: 'accepted',
      durationMs: 1,
      estCostMicros: 250_000
    });
    expect(find(await invites(), GUEST)).toMatchObject({ status: 'active', monthSpentUsd: 0.25 });
    const settings = await ctx.app.inject({ method: 'GET', url: '/api/admin/settings' });
    expect(settings.json<AdminSettings>().monthSpentUsd).toBe(0.25);
  });

  it('sets the default limit and one of their own per person', async () => {
    const guest = await ctx.signInAs(GUEST);
    const limit = async () =>
      (await guest.inject({ method: 'GET', url: '/api/settings' })).json().monthlyLimitUsd;
    const { id } = find(await invites(), GUEST);
    expect(await limit()).toBe(5);
    await ctx.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      payload: { defaultUserLimitUsd: 8 }
    });
    expect(await limit()).toBe(8);
    await change(id, { limit: { kind: 'custom', usd: 2.5 } });
    expect(await limit()).toBe(2.5);
    await change(id, { limit: { kind: 'none' } });
    expect(await limit()).toBeNull();
    expect((await change(id, { limit: { kind: 'custom', usd: 0 } })).statusCode).toBe(400);
    expect((await change(id, {})).statusCode).toBe(400);
    expect((await change('unknown', { limit: { kind: 'none' } })).statusCode).toBe(404);
  });

  it('gives and takes the admin role at once, but protects the configured admin', async () => {
    const guest = await ctx.signInAs(GUEST);
    const list = await invites();
    const guestId = find(list, GUEST).id;
    const own = find(list, TEST_ADMIN_EMAIL);
    expect(own.protected).toBe(true);

    await change(guestId, { role: 'admin' });
    const asGuest = async (method: 'PATCH' | 'DELETE', id: string, payload?: object) =>
      (await guest.inject({ method, url: `/api/admin/invites/${id}`, payload })).statusCode;
    expect(await asGuest('PATCH', own.id, { role: 'member' })).toBe(400);
    expect(await asGuest('DELETE', own.id)).toBe(400);
    // Nor can admins remove themselves by accident.
    expect(await asGuest('DELETE', guestId)).toBe(400);

    await change(guestId, { role: 'member' });
    expect(await asGuest('DELETE', own.id)).toBe(403);
  });
});
