import crypto from 'node:crypto';
import { isIP } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../lib/http-error.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Address of the person's browser, for rate limits. */
    visitorIp: string;
  }
}

/** Set by the web app's host on each request (apps/web/functions/api/[[path]].ts). */
const SECRET_HEADER = 'x-contrate-me-proxy-secret';
const VISITOR_IP_HEADER = 'x-contrate-me-visitor-ip';

const digest = (value: string) => crypto.createHash('sha256').update(value).digest();

/**
 * With a secret, only the web app's host may call the API, and it says who the visitor is.
 * The health check stays open for monitoring. Without one, the visitor is whoever connects,
 * or whom `TRUSTED_PROXIES` report.
 */
export function registerProxyGuard(app: FastifyInstance, secret: string, appUrl: string): void {
  const expected = digest(secret);
  app.decorateRequest('visitorIp', '');
  app.addHook('onRequest', async (request) => {
    request.visitorIp = request.ip;
    if (!secret || request.routeOptions.url === '/api/health') return;
    const { [SECRET_HEADER]: given, [VISITOR_IP_HEADER]: visitorIp } = request.headers;
    if (typeof given !== 'string' || !crypto.timingSafeEqual(digest(given), expected)) {
      throw new HttpError(403, `Pedido recusado: abra o app em ${appUrl}.`, {
        code: 'DIRECT_ACCESS'
      });
    }
    if (typeof visitorIp === 'string' && isIP(visitorIp)) request.visitorIp = visitorIp;
  });
}
