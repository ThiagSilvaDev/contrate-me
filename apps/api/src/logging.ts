import type { FastifyInstance, FastifyRequest } from 'fastify';

/** The route's pattern. The address itself has record IDs and, after Google, a sign-in code. */
function routeOf(request: FastifyRequest): string {
  return request.routeOptions?.url ?? 'unknown';
}

/** One line per finished request, in place of Fastify's two, which include the address. */
export function logRequests(app: FastifyInstance): void {
  app.addHook('onResponse', async (request, reply) => {
    const route = routeOf(request);
    const status = reply.statusCode;
    // Checked every minute from outside; only a failure says something.
    if (route === '/api/health' && status < 400) return;
    request.log.info(
      { method: request.method, route, status, ms: Math.round(reply.elapsedTime) },
      'Request completed'
    );
  });
}
