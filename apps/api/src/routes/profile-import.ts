import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ImportCvTextInputSchema, ProfileImportInputSchema } from '@vitfolio/shared';
import { HttpError, parseBodyOrThrow } from '../lib/http-error.js';
import type { ForUser } from '../services/for-user.js';
import type { ProfileImportService } from '../services/profile-import-service.js';
import { userOf } from './access-guard.js';

/** Imports an existing CV into the Master Profile: a draft that stores nothing, then the save. */
export function registerProfileImportRoutes(
  app: FastifyInstance,
  importsOf: ForUser<ProfileImportService>
): void {
  const service = (request: FastifyRequest) => importsOf(userOf(request).id);

  app.post('/api/profile/import/draft', async (request, reply) => {
    const { text } = parseBodyOrThrow(
      ImportCvTextInputSchema,
      request.body,
      (error) => error.issues[0]?.message ?? 'Texto inválido.'
    );
    // Leaving the page or pressing "Cancelar" also stops the AI, which costs by the word.
    const left = new AbortController();
    reply.raw.on('close', () => left.abort());
    try {
      return await service(request).draft(text, {
        accountName: userOf(request).name,
        signal: left.signal
      });
    } catch (err) {
      // Nobody is waiting for this answer, and a person who gives up is not a failure to log.
      if (left.signal.aborted) throw new HttpError(499, 'Importação cancelada.');
      throw err;
    }
  });

  app.post('/api/profile/import', async (request) => {
    const input = parseBodyOrThrow(
      ProfileImportInputSchema,
      request.body,
      'Alguns dados do currículo estão incompletos. Confira os campos e tente de novo.'
    );
    return await service(request).save(input);
  });
}
