import type { FastifyInstance } from 'fastify';
import { HttpError } from '../lib/http-error.js';
import { toFetchHeaders } from '../lib/headers.js';
import { AUTH_BASE_PATH, type AuthService } from '../services/auth-service.js';
import { userOf } from './access-guard.js';

export function registerAuthRoutes(app: FastifyInstance, auth: AuthService): void {
  app.get('/api/session', async (request) => userOf(request));

  app.get('/api/auth/options', async () => auth.options());

  app.route({
    method: ['GET', 'POST'],
    url: `${AUTH_BASE_PATH}/*`,
    handler: async (request, reply) => {
      const response = await auth.handle({
        method: request.method,
        url: request.url,
        headers: toFetchHeaders(request.headers),
        body: request.body,
        clientIp: request.visitorIp
      });
      if (!response) throw new HttpError(404, 'Página não encontrada.');
      reply.code(response.status);
      response.headers.forEach((value, name) => {
        if (name !== 'set-cookie') reply.header(name, value);
      });
      for (const cookie of response.headers.getSetCookie()) reply.header('set-cookie', cookie);
      return reply.header('Cache-Control', 'no-store').send(await response.text());
    }
  });
}
