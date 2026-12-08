import type { FastifyInstance } from 'fastify';
import { UpdateSettingsInputSchema } from '@contrate-me/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { parseBodyOrThrow } from '../lib/http-error.js';
import { getSettingsResponse, updateSettings } from '../repositories/settings-repository.js';
import { pdfExportHealth } from '../services/documents/pdf-export.js';

export function registerSettingsRoutes(
  app: FastifyInstance,
  db: AppDatabase,
  config: AppConfig
): void {
  app.get('/api/health', async () => {
    return {
      ok: true,
      database: { ok: true },
      pdfExport: await pdfExportHealth()
    };
  });

  app.get('/api/settings', async () => {
    return getSettingsResponse(db, config);
  });

  app.put('/api/settings', async (request) => {
    const input = parseBodyOrThrow(
      UpdateSettingsInputSchema,
      request.body,
      'Configurações inválidas'
    );
    return updateSettings(db, config, input);
  });
}
