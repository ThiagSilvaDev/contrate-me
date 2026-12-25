import type { FastifyInstance } from 'fastify';
import { InviteRequestInputSchema } from '@vitfolio/shared';
import { parseBodyOrThrow } from '../lib/http-error.js';
import type { InviteRequestService } from '../services/invite-request-service.js';

/** Asking is public (see `PUBLIC_ROUTES`); reading and discarding are for admins. */
export function registerInviteRequestRoutes(
  app: FastifyInstance,
  requests: InviteRequestService
): void {
  app.post('/api/invite-requests', async (request, reply) => {
    const input = parseBodyOrThrow(
      InviteRequestInputSchema,
      request.body,
      'Informe um e-mail válido.'
    );
    await requests.request(input, request.ip);
    return reply.code(204).send();
  });

  app.get('/api/admin/invite-requests', async () => requests.list());

  app.delete<{ Params: { id: string } }>('/api/admin/invite-requests/:id', async (request) =>
    requests.discard(request.params.id)
  );
}
