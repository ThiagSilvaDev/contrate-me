import type { FastifyInstance } from 'fastify';
import { UpdateSettingsInputSchema } from '@contrate-me/shared';
import { parseBodyOrThrow } from '../lib/http-error.js';
import type { SettingsService } from '../services/settings-service.js';

export function registerSettingsRoutes(app: FastifyInstance, service: SettingsService): void {
  app.get('/api/health', async () => {
    return service.health();
  });

  app.get('/api/settings', async () => {
    return service.get();
  });

  app.put('/api/settings', async (request) => {
    const input = parseBodyOrThrow(
      UpdateSettingsInputSchema,
      request.body,
      'Configurações inválidas'
    );
    return service.update(input);
  });
}
