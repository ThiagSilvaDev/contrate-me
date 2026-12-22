import type { AppDatabase } from '../db/client.js';
import {
  cachedHealthCheck,
  pdfExportHealth,
  type PdfExportHealth
} from './documents/pdf-export.js';

/** A database that takes longer than this to answer counts as down. */
const DATABASE_TIMEOUT_MS = 3000;

export interface HealthReport {
  /** Whether the app can be used. Only the database decides: without the PDF converter, Word still works. */
  ok: boolean;
  database: { ok: boolean };
  pdfExport: PdfExportHealth;
}

export interface HealthServiceDeps {
  db: AppDatabase;
  /** Checks the PDF converter; answers are cached, since each check starts LibreOffice. */
  pdfHealth?: () => Promise<PdfExportHealth>;
  databaseTimeoutMs?: number;
}

/** Whether the parts the app depends on work. Public, so it says nothing about users. */
export class HealthService {
  private readonly pdfHealth: () => Promise<PdfExportHealth>;

  constructor(private readonly deps: HealthServiceDeps) {
    this.pdfHealth = cachedHealthCheck(deps.pdfHealth ?? (() => pdfExportHealth()));
  }

  async health(): Promise<HealthReport> {
    const [database, pdfExport] = await Promise.all([this.databaseResponds(), this.pdfHealth()]);
    return { ok: database, database: { ok: database }, pdfExport };
  }

  private async databaseResponds(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), this.deps.databaseTimeoutMs ?? DATABASE_TIMEOUT_MS);
    });
    const query = this.deps.db.$queryRaw`SELECT 1`.then(
      () => true,
      () => false
    );
    try {
      return await Promise.race([query, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
