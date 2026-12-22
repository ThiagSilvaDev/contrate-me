import type { AppDatabase } from '../db/client.js';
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

export interface HealthServiceDeps {
  db: AppDatabase;
  /** Checks the PDF converter; answers are cached, since each check starts LibreOffice. */
  pdfHealth?: () => Promise<PdfExportHealth>;
}

/** Whether the parts the app depends on work. Public, so it says nothing about users. */
export class HealthService {
  private readonly pdfHealth: () => Promise<PdfExportHealth>;

  constructor(private readonly deps: HealthServiceDeps) {
    this.pdfHealth = cachedHealthCheck(deps.pdfHealth ?? (() => pdfExportHealth()));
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
      await this.deps.db.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
