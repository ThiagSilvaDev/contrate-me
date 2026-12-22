import {
  MICROS_PER_USD,
  type AdminSettings,
  type CreateInviteInput,
  type Invite,
  type SessionUser,
  type UpdateAdminSettingsInput,
  type UpdateInviteInput
} from '@contrate-me/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { withTransaction } from '../db/transaction.js';
import { HttpError } from '../lib/http-error.js';
import * as accessRepo from '../repositories/access-repository.js';
import type { AccessRecord } from '../repositories/access-repository.js';
import { costMicrosByUser, sumCostMicrosInRange } from '../repositories/ai-usage-repository.js';
import { getAdminSettings, updateAdminSettings } from '../repositories/settings-repository.js';
import { utcMonthBounds } from './ai/budget-guard.js';

export interface AdminServiceDeps {
  db: AppDatabase;
  config: AppConfig;
  /** Called when a budget or a limit changes, so spend guards clear cached totals. */
  onLimitsChanged?: () => void;
  /** Called with the user who lost access, to end what they have running. */
  onAccessRemoved?: (userId: string) => void;
}

/** Invites, limits and app-wide settings. Its routes only answer admins. */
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
    return (await accessRepo.listAccess(db)).map(({ removed, userId, ...access }) => ({
      ...access,
      status: removed ? 'removed' : userId ? 'active' : 'pending',
      monthSpentUsd: (userId ? (spend.get(userId) ?? 0) : 0) / MICROS_PER_USD,
      protected: this.isProtected(access, admin)
    }));
  }

  async invite(admin: SessionUser, { email, role }: CreateInviteInput): Promise<Invite[]> {
    await withTransaction(this.deps.db, async () => {
      if (await accessRepo.findActiveAccess(this.deps.db, email)) {
        throw new HttpError(409, 'Esta pessoa já tem acesso.');
      }
      await accessRepo.grantAccess(this.deps.db, email, role);
    });
    return await this.listInvites(admin);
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
    if (userId) this.deps.onAccessRemoved?.(userId);
    return await this.listInvites(admin);
  }

  private async requireActive(id: string): Promise<AccessRecord> {
    const access = await accessRepo.findAccessById(this.deps.db, id);
    if (!access || access.removed) throw new HttpError(404, 'Convite não encontrado.');
    return access;
  }
}
