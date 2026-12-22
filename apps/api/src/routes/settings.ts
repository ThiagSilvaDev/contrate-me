import type { FastifyInstance } from 'fastify';
import { UpdateSettingsInputSchema } from '@contrate-me/shared';
import { parseBodyOrThrow } from '../lib/http-error.js';
import type { ForUser } from '../services/for-user.js';
import type { HealthService } from '../services/health-service.js';
import type { SettingsService } from '../services/settings-service.js';
import { userOf } from './access-guard.js';

export function registerSettingsRoutes(
  app: FastifyInstance,
  healthService: HealthService,
  settingsOf: ForUser<SettingsService>
): void {
  // Uptime checks look at the status code.
  app.get('/api/health', async (_request, reply) => {
    const report = await healthService.health();
    return reply.code(report.ok ? 200 : 503).send(report);
  });

  app.get('/api/settings', async (request) => {
    return settingsOf(userOf(request).id).get();
  });

  app.put('/api/settings', async (request) => {
    const input = parseBodyOrThrow(
      UpdateSettingsInputSchema,
      request.body,
      'Configurações inválidas'
    );
    return settingsOf(userOf(request).id).update(input);
  });
}
