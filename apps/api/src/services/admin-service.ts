import {
  MICROS_PER_USD,
  type AdminSettings,
  type CreateInviteInput,
  type Invite,
  type InviteResult,
  type SessionUser,
  type UpdateAdminSettingsInput,
  type UpdateInviteInput
} from '@contrate-me/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { withTransaction } from '../db/transaction.js';
import { HttpError } from '../lib/http-error.js';
import { listArtifactPaths } from '../repositories/application-repository.js';
import * as accessRepo from '../repositories/access-repository.js';
import type { AccessRecord } from '../repositories/access-repository.js';
import { costMicrosByUser, sumCostMicrosInRange } from '../repositories/ai-usage-repository.js';
import { getAdminSettings, updateAdminSettings } from '../repositories/settings-repository.js';
import { utcMonthBounds } from './ai/budget-guard.js';
import { eraseArtifact } from './artifact-storage.js';
import type { EmailSender } from './email/email-sender.js';

export interface AdminServiceDeps {
  db: AppDatabase;
  config: AppConfig;
  email: EmailSender;
  logError?: (err: unknown, message: string) => void;
  /** Called when a budget or a limit changes, so spend guards clear cached totals. */
  onLimitsChanged?: () => void;
  /** Ends what a user who lost access has running, and resolves when it ended. */
  onAccessRemoved?: (userId: string) => Promise<void>;
}

/** Invites, limits, app-wide settings and the deletion of people's data. Its routes only answer admins. */
export class AdminService {
  constructor(private readonly deps: AdminServiceDeps) {}

  async getSettings(): Promise<AdminSettings> {
    const { db, config } = this.deps;
    const { fromIso, toIso } = utcMonthBounds(new Date());
    return {
      ...(await getAdminSettings(db, config)),
      monthSpentUsd: (await sumCostMicrosInRange(db, null, fromIso, toIso)) / MICROS_PER_USD
    };
  }

  async updateSettings(input: UpdateAdminSettingsInput): Promise<AdminSettings> {
    await updateAdminSettings(this.deps.db, input);
    this.deps.onLimitsChanged?.();
    return await this.getSettings();
  }

  /** The configured admin cannot be locked out, and nobody removes or demotes themselves. */
  private isProtected(access: Pick<AccessRecord, 'email'>, admin: SessionUser): boolean {
    return access.email === this.deps.config.auth.adminEmail || access.email === admin.email;
  }

  async listInvites(admin: SessionUser): Promise<Invite[]> {
    const { db } = this.deps;
    const { fromIso, toIso } = utcMonthBounds(new Date());
    const spend = await costMicrosByUser(db, fromIso, toIso);
    return (await accessRepo.listAccess(db)).map(({ removed, account, ...access }) => ({
      ...access,
      name: account?.name ?? '',
      status: removed ? 'removed' : account ? 'active' : 'pending',
      monthSpentUsd: (account ? (spend.get(account.id) ?? 0) : 0) / MICROS_PER_USD,
      lastSeenAt: account?.lastSeenAt?.toISOString() ?? null,
      protected: this.isProtected(access, admin)
    }));
  }

  async invite(
    admin: SessionUser,
    { email, role, limit }: CreateInviteInput
  ): Promise<InviteResult> {
    await withTransaction(this.deps.db, async () => {
      if (await accessRepo.findActiveAccess(this.deps.db, email)) {
        throw new HttpError(409, 'Esta pessoa já tem acesso.');
      }
      await accessRepo.grantAccess(this.deps.db, email, role, limit);
    });
    this.deps.onLimitsChanged?.();
    return await this.sendInvite(admin, email);
  }

  /** Sends the invite email again. */
  async resendInvite(admin: SessionUser, id: string): Promise<InviteResult> {
    const { email } = await this.requireActive(id);
    return await this.sendInvite(admin, email);
  }

  /** The person can already sign in, so a failure is reported instead of undoing the invite. */
  private async sendInvite(admin: SessionUser, to: string): Promise<InviteResult> {
    let emailSent = true;
    try {
      await this.deps.email.sendInvite({
        to,
        invitedBy: admin.name || admin.email,
        appUrl: this.deps.config.auth.appUrl
      });
    } catch (err) {
      emailSent = false;
      this.deps.logError?.(err, 'Could not send the invite');
    }
    return { invites: await this.listInvites(admin), emailSent };
  }

  async updateInvite(admin: SessionUser, id: string, input: UpdateInviteInput): Promise<Invite[]> {
    const access = await this.requireActive(id);
    if (input.role && input.role !== access.role && this.isProtected(access, admin)) {
      throw new HttpError(400, 'O papel desta conta não pode ser alterado.');
    }
    await accessRepo.updateAccess(this.deps.db, id, input);
    this.deps.onLimitsChanged?.();
    return await this.listInvites(admin);
  }

  /** Ends the person's access and sessions now; their data stays for a new invite. */
  async removeInvite(admin: SessionUser, id: string): Promise<Invite[]> {
    const access = await this.requireActive(id);
    if (this.isProtected(access, admin)) {
      throw new HttpError(400, 'Esta conta não pode ser removida.');
    }
    const userId = await accessRepo.revokeAccess(this.deps.db, access);
    if (userId) void this.deps.onAccessRemoved?.(userId);
    return await this.listInvites(admin);
  }

  /** Deletes for good everything of someone already removed, files included. */
  async deletePerson(admin: SessionUser, id: string): Promise<Invite[]> {
    const { db } = this.deps;
    const access = (await accessRepo.listAccess(db)).find((person) => person.id === id);
    if (!access) throw new HttpError(404, 'Pessoa não encontrada.');
    const hasAccess = new HttpError(409, 'Remova o acesso desta pessoa antes de excluir os dados.');
    if (!access.removed) throw hasAccess;
    if (access.account) {
      await this.deps.onAccessRemoved?.(access.account.id);
      // Before the rows that point to them, so a failure can be tried again.
      const files = await listArtifactPaths(db, access.account.id);
      await Promise.all(files.map(eraseArtifact));
    }
    // Checks again: someone may have invited the person back meanwhile.
    if (!(await accessRepo.deleteRemovedPerson(db, access))) throw hasAccess;
    return await this.listInvites(admin);
  }

  private async requireActive(id: string): Promise<AccessRecord> {
    const access = await accessRepo.findAccessById(this.deps.db, id);
    if (!access || access.removed) throw new HttpError(404, 'Convite não encontrado.');
    return access;
  }
}
