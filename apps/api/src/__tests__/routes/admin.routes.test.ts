import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminSettings, Invite, InviteResult } from '@contrate-me/shared';
import type { ApiClient } from '../../dev/sign-in.js';
import { insertAiCall } from '../../repositories/ai-usage-repository.js';
import { getEffectiveApiKey } from '../../repositories/settings-repository.js';
import { AdminService } from '../../services/admin-service.js';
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

    // Not readable in the database or its backups, and useless without the same secret.
    const [row] = await ctx.db.appSetting.findMany({ where: { key: 'openaiApiKey' } });
    expect(row!.value).not.toContain('secret');
    expect(await getEffectiveApiKey(ctx.db, ctx.config, 'openai')).toBe('sk-proj-secret-1234');
    const auth = { ...ctx.config.auth, secret: 'another-secret-with-enough-characters' };
    const config = { ...ctx.config, auth, openaiApiKey: 'sk-from-env' };
    expect(await getEffectiveApiKey(ctx.db, config, 'openai')).toBe('sk-from-env');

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
  const remove = (id: string, suffix = '') =>
    ctx.app.inject({ method: 'DELETE', url: `/api/admin/invites/${id}${suffix}` });
  const idOf = async (client: ApiClient) =>
    (await client.inject({ method: 'GET', url: '/api/session' })).json<{ id: string }>().id;
  const spend = (userId: string, applicationId?: string) =>
    insertAiCall(ctx.db, {
      id: `call-${userId}`,
      userId,
      applicationId,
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

  it('invites once per address and shows who signed in and what they spent', async () => {
    const created = await invite({ email: ' Bruno@Exemplo.com ' });
    expect(created.statusCode).toBe(201);
    expect(created.json<InviteResult>().emailSent).toBe(true);
    expect(ctx.inbox.invited).toEqual([GUEST]);
    expect(find(created.json<InviteResult>().invites, GUEST)).toMatchObject({
      role: 'member',
      status: 'pending',
      lastSeenAt: null,
      limit: { kind: 'default' },
      monthSpentUsd: 0,
      protected: false
    });
    expect((await invite({ email: GUEST })).statusCode).toBe(409);
    expect((await invite({ email: 'nada' })).json()).toMatchObject({
      error: 'Informe um e-mail válido.'
    });

    const guest = await ctx.signInAs(GUEST);
    await spend(await idOf(guest));
    const active = find(await invites(), GUEST);
    expect(active).toMatchObject({ status: 'active', monthSpentUsd: 0.25 });
    expect(Date.now() - Date.parse(active.lastSeenAt!)).toBeLessThan(60_000);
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

  it('invites with a limit, which someone invited again keeps unless it changes', async () => {
    const limit = { kind: 'custom', usd: 3 };
    await invite({ email: GUEST, limit });
    await ctx.signInAs(GUEST);
    const { id } = find(await invites(), GUEST);
    expect(find(await invites(), GUEST).limit).toEqual(limit);

    await remove(id);
    const again = await invite({ email: GUEST });
    expect(find(again.json<InviteResult>().invites, GUEST).limit).toEqual(limit);
    await remove(id);
    const changed = await invite({ email: GUEST, limit: { kind: 'none' } });
    expect(find(changed.json<InviteResult>().invites, GUEST).limit).toEqual({ kind: 'none' });
  });

  it('keeps an invite whose email failed, and sends it again when asked', async () => {
    vi.spyOn(ctx.inbox, 'sendInvite').mockRejectedValueOnce(new Error('SMTP is down'));
    const created = (await invite({ email: GUEST })).json<InviteResult>();
    expect(created.emailSent).toBe(false);
    const { id, status } = find(created.invites, GUEST);
    expect(status).toBe('pending');

    const resend = (target: string) =>
      ctx.app.inject({ method: 'POST', url: `/api/admin/invites/${target}/email` });
    expect((await resend(id)).json<InviteResult>().emailSent).toBe(true);
    expect(ctx.inbox.invited).toEqual([GUEST]);
    expect((await resend('unknown')).statusCode).toBe(404);
  });

  it('leaves nothing of an invite cancelled before it was used', async () => {
    const { id } = find((await invite({ email: GUEST })).json<InviteResult>().invites, GUEST);
    expect(find((await remove(id)).json<Invite[]>(), GUEST)).toBeUndefined();
    expect(await ctx.db.invite.count({ where: { email: GUEST } })).toBe(0);
  });

  it('deletes everything of a removed person, but not what they spent', async () => {
    const guest = await ctx.signInAs(GUEST);
    const userId = await idOf(guest);
    const { id } = find(await invites(), GUEST);
    // Reading the profile creates it.
    await guest.inject({ method: 'GET', url: '/api/profile' });
    const profile = await ctx.db.profile.findUniqueOrThrow({ where: { userId } });
    const file = path.join(ctx.tempArtifactsDir, 'guest.pdf');
    await fs.writeFile(file, 'pdf');
    const now = new Date().toISOString();
    const application = { rawJobText: 'Vaga', createdAt: now, updatedAt: now };
    await ctx.db.application.create({
      data: { id: 'guest-app', profileId: profile.id, pdfPath: file, ...application }
    });
    const skill = { name: 'n', body: 'b', createdAt: now, updatedAt: now };
    await ctx.db.instructionSkill.create({ data: { id: 'guest-skill', userId, ...skill } });
    await ctx.db.instructionSkill.create({
      data: { id: 'admin-skill', userId: ctx.userId, ...skill }
    });
    await spend(userId, 'guest-app');

    const codeLimits = () => ctx.db.signInCodeLimit.count({ where: { email: GUEST } });

    expect((await remove(id, '/data')).statusCode).toBe(409);
    expect(await ctx.db.application.count()).toBe(1);
    expect(await codeLimits()).toBeGreaterThan(0);

    await remove(id);
    const deleted = await remove(id, '/data');
    expect(deleted.json<Invite[]>().map(({ email }) => email)).toEqual([TEST_ADMIN_EMAIL]);
    expect(await ctx.db.user.findMany({ select: { id: true } })).toEqual([{ id: ctx.userId }]);
    expect(await ctx.db.profile.count({ where: { userId } })).toBe(0);
    expect(await ctx.db.application.count()).toBe(0);
    expect(await codeLimits()).toBe(0);
    expect((await ctx.db.instructionSkill.findMany()).map((row) => row.id)).toEqual([
      'admin-skill'
    ]);
    await expect(fs.access(file)).rejects.toThrow();

    expect(await ctx.db.aiCall.findFirstOrThrow()).toMatchObject({
      userId: null,
      applicationId: null,
      estCostMicros: 250_000
    });
    const settings = await ctx.app.inject({ method: 'GET', url: '/api/admin/settings' });
    expect(settings.json<AdminSettings>().monthSpentUsd).toBe(0.25);

    expect((await remove(id, '/data')).statusCode).toBe(404);
    const newcomer = await ctx.signInAs(GUEST);
    expect(await idOf(newcomer)).not.toBe(userId);
  });

  it('waits for what the person has running, and keeps the data if a file cannot go', async () => {
    const guest = await ctx.signInAs(GUEST);
    await guest.inject({ method: 'GET', url: '/api/profile' });
    const { id } = find(await invites(), GUEST);
    await remove(id);
    const userId = (await ctx.db.user.findUniqueOrThrow({ where: { email: GUEST } })).id;
    const profile = await ctx.db.profile.findUniqueOrThrow({ where: { userId } });
    // A folder, which deleting a file refuses.
    const stuck = path.join(ctx.tempArtifactsDir, 'stuck.pdf');
    await fs.mkdir(stuck);

    let end = () => {};
    const ended = new Promise<void>((resolve) => (end = resolve));
    const onAccessRemoved = vi.fn(async () => await ended);
    const service = new AdminService({
      db: ctx.db,
      config: ctx.config,
      email: ctx.inbox,
      onAccessRemoved
    });
    const admin = { id: ctx.userId, email: TEST_ADMIN_EMAIL, name: '', role: 'admin' } as const;
    const deletion = service.deletePerson(admin, id);
    await vi.waitFor(() => expect(onAccessRemoved).toHaveBeenCalledWith(userId));
    // What was running stores its file just before it ends.
    const now = new Date().toISOString();
    const application = { rawJobText: 'Vaga', createdAt: now, updatedAt: now };
    await ctx.db.application.create({
      data: { id: 'late', profileId: profile.id, pdfPath: stuck, ...application }
    });
    end();
    await expect(deletion).rejects.toThrow();
    expect(await ctx.db.user.count({ where: { id: userId } })).toBe(1);

    await fs.rmdir(stuck);
    await service.deletePerson(admin, id);
    expect(await ctx.db.user.count({ where: { id: userId } })).toBe(0);
  });

  it('never deletes the data of someone who still has access, such as the admin', async () => {
    const own = find(await invites(), TEST_ADMIN_EMAIL);
    expect((await remove(own.id, '/data')).statusCode).toBe(409);
    expect(await ctx.db.user.count({ where: { id: ctx.userId } })).toBe(1);
  });
});
