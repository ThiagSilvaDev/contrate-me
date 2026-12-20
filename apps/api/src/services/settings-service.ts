import { sql } from 'drizzle-orm';
import type { SettingsResponse, UpdateSettingsInput } from '@contrate-me/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { getSettingsResponse, updateSettings } from '../repositories/settings-repository.js';
import {
  cachedHealthCheck,
  pdfExportHealth,
  type PdfExportHealth
} from './documents/pdf-export.js';

export interface HealthReport {
  ok: boolean;
  database: { ok: boolean };
  pdfExport: PdfExportHealth;
}

export interface SettingsServiceDeps {
  db: AppDatabase;
  config: AppConfig;
  /** Checks the PDF converter; answers are cached, since each check starts LibreOffice. */
  pdfHealth?: () => Promise<PdfExportHealth>;
  /** Called whenever `monthlyBudgetUsd` is updated so spend guards clear cached totals. */
  onBudgetChanged?: () => void;
}

export class SettingsService {
  private readonly pdfHealth: () => Promise<PdfExportHealth>;

  constructor(private readonly deps: SettingsServiceDeps) {
    this.pdfHealth = cachedHealthCheck(deps.pdfHealth ?? (() => pdfExportHealth()));
  }

  async get(): Promise<SettingsResponse> {
    return await getSettingsResponse(this.deps.db, this.deps.config);
  }

  async update(input: UpdateSettingsInput): Promise<SettingsResponse> {
    const updated = await updateSettings(this.deps.db, this.deps.config, input);
    if (input.monthlyBudgetUsd !== undefined) {
      this.deps.onBudgetChanged?.();
    }
    return updated;
  }

  /** The API answers while running; the database and the PDF converter are checked for real. */
  async health(): Promise<HealthReport> {
    return {
      ok: true,
      database: { ok: await this.databaseResponds() },
      pdfExport: await this.pdfHealth()
    };
  }

  private async databaseResponds(): Promise<boolean> {
    try {
      await this.deps.db.execute(sql`SELECT 1`);
      return true;
    } catch {
      return false;
    }
  }
}
