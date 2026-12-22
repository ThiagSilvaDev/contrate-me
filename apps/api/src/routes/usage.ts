import type { FastifyInstance, FastifyRequest } from 'fastify';
import { UsageQuerySchema } from '@contrate-me/shared';
import { parseBodyOrThrow } from '../lib/http-error.js';
import type { ForUser } from '../services/for-user.js';
import type { UsageService } from '../services/usage-service.js';
import { userOf } from './access-guard.js';

export function registerUsageRoutes(app: FastifyInstance, usageOf: ForUser<UsageService>): void {
  const usageService = (request: FastifyRequest) => usageOf(userOf(request).id);

  app.get('/api/usage', async (request) => {
    const query = parseBodyOrThrow(
      UsageQuerySchema,
      request.query,
      (error) => error.issues[0]?.message ?? 'Parâmetros de consulta inválidos.'
    );
    return await usageService(request).summarize(query);
  });

  app.get<{ Params: { id: string } }>('/api/applications/:id/usage', async (request) => {
    return await usageService(request).forApplication(request.params.id);
  });
}
