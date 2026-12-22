import type { SettingsResponse, UpdateSettingsInput } from '@contrate-me/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { getSettingsResponse, updateSettings } from '../repositories/settings-repository.js';

/** One user's preferences. Provider keys, budgets and limits belong to `AdminService`. */
export class SettingsService {
  constructor(private readonly deps: { db: AppDatabase; config: AppConfig; userId: string }) {}

  async get(): Promise<SettingsResponse> {
    return await getSettingsResponse(this.deps.db, this.deps.config, this.deps.userId);
  }

  async update(input: UpdateSettingsInput): Promise<SettingsResponse> {
    await updateSettings(this.deps.db, this.deps.userId, input);
    return await this.get();
  }
}
