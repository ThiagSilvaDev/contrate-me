import type { FastifyInstance, FastifyRequest } from 'fastify';
import { UNAUTHENTICATED_CODE, type SessionUser } from '@vitfolio/shared';
import { toFetchHeaders } from '../lib/headers.js';
import { HttpError } from '../lib/http-error.js';
import type { AuthService } from '../services/auth-service.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the access guard; read it through `userOf`. */
    sessionUser: SessionUser | null;
  }
}

/** Every route that answers without a session. All others require one. */
export const PUBLIC_ROUTES: ReadonlySet<string> = new Set([
  '/api/health',
  '/api/auth/options',
  '/api/auth/*',
  '/api/invite-requests'
]);

/** Routes below this path answer only admins. */
export const ADMIN_PREFIX = '/api/admin/';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** The signed-in user of a protected route. */
export function userOf(request: FastifyRequest): SessionUser {
  // Unreachable while the guard runs; a route it missed fails closed.
  if (!request.sessionUser) throw unauthenticated();
  return request.sessionUser;
}

function unauthenticated(): HttpError {
  return new HttpError(401, 'Sua sessão terminou. Entre de novo para continuar.', {
    code: UNAUTHENTICATED_CODE
  });
}

/**
 * Browsers attach the session cookie to requests other sites start, so a request that
 * changes something must say it came from the app itself. Browsers always send `Origin`
 * on these; `Sec-Fetch-Site` covers the rare one that does not.
 */
function assertSameOrigin(request: FastifyRequest, appOrigin: string): void {
  if (SAFE_METHODS.has(request.method)) return;
  const { origin, 'sec-fetch-site': site } = request.headers;
  if (origin === undefined ? site === 'same-origin' : origin === appOrigin) return;
  throw new HttpError(403, `Pedido recusado: abra o app em ${appOrigin}.`, { code: 'CROSS_SITE' });
}

/** Protects every route registered after it. */
export function registerAccessGuard(
  app: FastifyInstance,
  auth: AuthService,
  appOrigin: string
): void {
  app.decorateRequest('sessionUser', null);
  app.addHook('onRequest', async (request, reply) => {
    assertSameOrigin(request, appOrigin);
    const route = request.routeOptions.url;
    // An unknown path has no route: the 404 handler answers it.
    if (route === undefined || PUBLIC_ROUTES.has(route)) return;
    const { user, cookies } = await auth.currentUser(toFetchHeaders(request.headers));
    for (const cookie of cookies) reply.header('set-cookie', cookie);
    if (!user) throw unauthenticated();
    if (route.startsWith(ADMIN_PREFIX) && user.role !== 'admin') {
      throw new HttpError(403, 'Só administradores podem fazer isso.', { code: 'ADMIN_ONLY' });
    }
    request.sessionUser = user;
  });
}
