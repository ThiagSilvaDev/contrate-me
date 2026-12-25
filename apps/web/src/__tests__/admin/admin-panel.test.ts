// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminSettings, Invite, InviteRequest } from '@vitfolio/shared';
import { AdminPanel } from '../../features/admin/state/admin-panel.svelte.js';
import { api } from '../../lib/api/index.js';
import { confirmDialog } from '../../lib/confirm.svelte.js';
import { toast } from '../../lib/toast.svelte.js';

const person = (id: string, status: Invite['status']): Invite => ({
  id,
  email: `${id}@exemplo.com`,
  name: '',
  role: 'member',
  status,
  limit: { kind: 'default' },
  monthSpentUsd: 0,
  createdAt: '2026-12-22T10:00:00.000Z',
  lastSeenAt: null,
  protected: false
});

const settings: AdminSettings = {
  monthlyBudgetUsd: null,
  defaultUserLimitUsd: 5,
  monthSpentUsd: 0
};

const ana = person('ana', 'active');
const bruno = person('bruno', 'pending');
const caio = person('caio', 'removed');

const request = (id: string): InviteRequest => ({
  id,
  email: `${id}@exemplo.com`,
  requestedAt: '2026-12-25T10:00:00.000Z'
});
const davi = request('davi');
const elisa = request('elisa');

describe('AdminPanel', () => {
  let panel: AdminPanel;

  beforeEach(async () => {
    vi.spyOn(api, 'getAdminSettings').mockResolvedValue(settings);
    vi.spyOn(api, 'listInvites').mockResolvedValue([caio, bruno, ana]);
    vi.spyOn(api, 'listInviteRequests').mockResolvedValue([davi, elisa]);
    vi.spyOn(toast, 'success').mockReturnValue(0);
    vi.spyOn(toast, 'error').mockReturnValue(0);
    panel = new AdminPanel();
    await panel.load();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('separates who has access, who was invited and who was removed', () => {
    expect([panel.people, panel.pending, panel.removed]).toEqual([[ana], [bruno], [caio]]);
  });

  it('shows why it could not load, and recovers', async () => {
    vi.mocked(api.listInvites).mockRejectedValueOnce(new Error('Sem conexão'));
    await panel.load();
    expect(panel.loadError).toBe('Sem conexão');
    await panel.load();
    expect(panel.loadError).toBe('');
  });

  it('asks before deleting data, and deletes only when confirmed', async () => {
    const remove = vi.spyOn(api, 'deletePerson').mockResolvedValue([ana, bruno]);
    const ask = vi.spyOn(confirmDialog, 'ask').mockResolvedValueOnce(false);
    await panel.deleteData(caio);
    expect(remove).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce(true);
    await panel.deleteData(caio);
    expect(remove).toHaveBeenCalledWith('caio');
    expect(panel.removed).toEqual([]);
  });

  it('says when the invite went out and when its email failed', async () => {
    const resend = vi.spyOn(api, 'resendInvite');
    resend.mockResolvedValueOnce({ invites: [bruno], emailSent: true });
    await panel.resend(bruno);
    expect(toast.success).toHaveBeenCalledOnce();
    resend.mockResolvedValueOnce({ invites: [bruno], emailSent: false });
    await panel.resend(bruno);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Copie o convite'));
  });

  it('takes a request off the list when the person is invited, from there or by hand', async () => {
    const create = vi.spyOn(api, 'createInvite');
    create.mockResolvedValueOnce({ invites: [person('davi', 'pending')], emailSent: true });
    await panel.acceptRequest(davi);
    expect(create).toHaveBeenCalledWith({ email: davi.email, role: 'member' });
    expect(toast.success).toHaveBeenCalledWith('Convite enviado para davi@exemplo.com.');
    expect(panel.requests).toEqual([elisa]);
    expect(panel.pending.map(({ email }) => email)).toEqual([davi.email]);

    create.mockResolvedValueOnce({ invites: [], emailSent: false });
    await panel.invite({ email: elisa.email, role: 'admin' });
    expect(panel.requests).toEqual([]);
  });

  it('keeps a request whose invite failed, and says when only its email did', async () => {
    const create = vi.spyOn(api, 'createInvite').mockRejectedValueOnce(new Error('Sem conexão'));
    await panel.acceptRequest(davi);
    expect(toast.error).toHaveBeenCalledWith('Sem conexão');
    expect(panel.requests).toEqual([davi, elisa]);

    create.mockResolvedValueOnce({ invites: [], emailSent: false });
    await panel.acceptRequest(davi);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Copie o convite'));
  });

  it('asks before discarding a request', async () => {
    const discard = vi.spyOn(api, 'discardInviteRequest').mockResolvedValue([elisa]);
    const ask = vi.spyOn(confirmDialog, 'ask').mockResolvedValueOnce(false);
    await panel.discardRequest(davi);
    expect(discard).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce(true);
    await panel.discardRequest(davi);
    expect(discard).toHaveBeenCalledWith('davi');
    expect(panel.requests).toEqual([elisa]);
  });

  it('runs one change at a time and keeps the list when one fails', async () => {
    let fail = (_: Error) => {};
    const update = vi
      .spyOn(api, 'updateInvite')
      .mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    const first = panel.setLimit(ana, { kind: 'none' });
    expect(await panel.setLimit(bruno, { kind: 'none' })).toBe(false);
    expect(update).toHaveBeenCalledOnce();
    fail(new Error('Falhou'));
    expect(await first).toBe(false);
    expect(toast.error).toHaveBeenCalledWith('Falhou');
    expect(panel.people).toEqual([ana]);
    expect(panel.saving).toBe(false);
  });
});
