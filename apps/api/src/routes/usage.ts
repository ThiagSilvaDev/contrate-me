import type { FastifyInstance } from 'fastify';
import { UsageQuerySchema } from '@contrate-me/shared';
import { parseBodyOrThrow } from '../lib/http-error.js';
import type { UsageService } from '../services/usage-service.js';

export function registerUsageRoutes(app: FastifyInstance, usageService: UsageService): void {
  app.get('/api/usage', async (request) => {
    const query = parseBodyOrThrow(
      UsageQuerySchema,
      request.query,
      (error) => error.issues[0]?.message ?? 'Parâmetros de consulta inválidos.'
    );
    return await usageService.summarize(query);
  });

  app.get<{ Params: { id: string } }>('/api/applications/:id/usage', async (request) => {
    return await usageService.forApplication(request.params.id);
  });
}
