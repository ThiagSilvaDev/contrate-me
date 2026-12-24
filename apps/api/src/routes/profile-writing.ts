import type { FastifyInstance } from 'fastify';
import { ImproveBulletsInputSchema } from '@vitfolio/shared';
import { HttpError, parseBodyOrThrow } from '../lib/http-error.js';
import type { ForUser } from '../services/for-user.js';
import type { ProfileWritingService } from '../services/profile-writing-service.js';
import { userOf } from './access-guard.js';

/** "Client closed request": nobody reads it, but it keeps a cancelled request out of the errors. */
const CLIENT_CLOSED_REQUEST = 499;

export function registerProfileWritingRoutes(
  app: FastifyInstance,
  writingOf: ForUser<ProfileWritingService>
): void {
  // Stateless: the body has the draft of the editor, and the answer is not stored.
  app.post('/api/profile/bullet-suggestions', async (request, reply) => {
    const input = parseBodyOrThrow(
      ImproveBulletsInputSchema,
      request.body,
      ({ issues }) =>
        issues.find(({ code }) => code === 'custom')?.message ??
        'Não foi possível ler este registro. Confira se algum texto ficou grande demais.'
    );
    const left = new AbortController();
    reply.raw.once('close', () => left.abort());
    // The person may have left before this handler ran, and then `close` was already emitted.
    if (request.raw.socket.destroyed) left.abort();
    try {
      left.signal.throwIfAborted();
      return await writingOf(userOf(request).id).improveBullets(input, left.signal);
    } catch (err) {
      if (!left.signal.aborted) throw err;
      throw new HttpError(CLIENT_CLOSED_REQUEST, 'Pedido cancelado.', { code: 'CANCELLED' });
    }
  });
}
