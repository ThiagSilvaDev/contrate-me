import type { FastifyInstance } from 'fastify';
import {
  CreateInviteInputSchema,
  UpdateAdminSettingsInputSchema,
  UpdateInviteInputSchema
} from '@contrate-me/shared';
import { parseBodyOrThrow } from '../lib/http-error.js';
import type { AdminService } from '../services/admin-service.js';
import { userOf } from './access-guard.js';

/** Admin-only by their path (see `ADMIN_PREFIX`). */
export function registerAdminRoutes(app: FastifyInstance, admin: AdminService): void {
  app.get('/api/admin/settings', async () => admin.getSettings());

  app.put('/api/admin/settings', async (request) =>
    admin.updateSettings(
      parseBodyOrThrow(UpdateAdminSettingsInputSchema, request.body, 'Configurações inválidas')
    )
  );

  app.get('/api/admin/invites', async (request) => admin.listInvites(userOf(request)));

  app.post('/api/admin/invites', async (request, reply) => {
    const input = parseBodyOrThrow(
      CreateInviteInputSchema,
      request.body,
      (error) => error.issues[0]?.message ?? 'Convite inválido.'
    );
    return reply.code(201).send(await admin.invite(userOf(request), input));
  });

  app.patch<{ Params: { id: string } }>('/api/admin/invites/:id', async (request) =>
    admin.updateInvite(
      userOf(request),
      request.params.id,
      parseBodyOrThrow(UpdateInviteInputSchema, request.body, 'Alteração inválida.')
    )
  );

  app.delete<{ Params: { id: string } }>('/api/admin/invites/:id', async (request) =>
    admin.removeInvite(userOf(request), request.params.id)
  );

  app.post<{ Params: { id: string } }>('/api/admin/invites/:id/email', async (request) =>
    admin.resendInvite(userOf(request), request.params.id)
  );

  app.delete<{ Params: { id: string } }>('/api/admin/invites/:id/data', async (request) =>
    admin.deletePerson(userOf(request), request.params.id)
  );
}
