import type { InjectOptions } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_PREFIX, PUBLIC_ROUTES } from '../../routes/access-guard.js';
import { createTestApp, routesOf, TEST_APP_URL, type TestAppContext } from '../test-helpers.js';

describe('Access to the API', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  const request = (route: string): InjectOptions => {
    const [method, url] = route.split(' ') as ['GET', string];
    return { method, url: url.replace(/:\w+/g, 'any'), headers: { origin: TEST_APP_URL } };
  };

  it('requires a session on every route but the public ones', async () => {
    const routes = routesOf(ctx.server);
    const isPublic = (route: string) => PUBLIC_ROUTES.has(route.split(' ')[1]!);
    expect(routes.filter(isPublic).sort()).toEqual([
      'GET /api/auth/*',
      'GET /api/auth/options',
      'GET /api/health',
      'POST /api/auth/*',
      'POST /api/invite-requests'
    ]);
    const closed = routes.filter((route) => !isPublic(route));
    expect(closed.length).toBeGreaterThan(40);
    for (const route of closed) {
      const res = await ctx.server.inject(request(route));
      expect([route, res.statusCode, res.json().code]).toEqual([route, 401, 'UNAUTHENTICATED']);
    }
    expect((await ctx.server.inject(request('GET /api/health'))).statusCode).toBe(200);
    expect((await ctx.server.inject(request('GET /api/auth/options'))).json()).toEqual({
      google: false
    });
  });

  it('refuses members on every admin route', async () => {
    const member = await ctx.signInAs('bruno@exemplo.com');
    const routes = routesOf(ctx.server).filter((route) => route.includes(` ${ADMIN_PREFIX}`));
    expect(routes.length).toBe(10);
    for (const route of routes) {
      const res = await member.inject(request(route));
      expect([route, res.statusCode, res.json().code]).toEqual([route, 403, 'ADMIN_ONLY']);
    }
  });

  it('refuses requests that other sites start, even with the session cookie', async () => {
    const { cookie } = ctx.app.headers;
    const send = (headers: Record<string, string>, method: 'PUT' | 'GET' = 'PUT') =>
      ctx.server.inject({
        method,
        url: '/api/settings',
        headers: { cookie, ...headers },
        ...(method === 'PUT' ? { payload: { targetPages: 1 } } : {})
      });
    const refused: Record<string, string>[] = [
      {},
      { origin: 'https://evil.example' },
      { origin: 'null' },
      { origin: `${TEST_APP_URL}.evil.example` },
      { origin: 'http://localhost:9999' },
      { 'sec-fetch-site': 'same-site' },
      { 'sec-fetch-site': 'cross-site' },
      { origin: 'https://evil.example', 'sec-fetch-site': 'same-origin' }
    ];
    for (const headers of refused) {
      const res = await send(headers);
      expect([headers, res.statusCode, res.json().code]).toEqual([headers, 403, 'CROSS_SITE']);
    }
    expect((await send({}, 'GET')).json().targetPages).toBe(2);
    expect((await send({ 'sec-fetch-site': 'same-origin' })).statusCode).toBe(200);
    expect((await send({ origin: TEST_APP_URL })).statusCode).toBe(200);
  });

  it('checks the origin of every route that changes something', async () => {
    const changing = routesOf(ctx.server).filter((route) => !route.startsWith('GET '));
    for (const route of changing) {
      const res = await ctx.app.inject({
        ...request(route),
        headers: { origin: 'https://evil.example' }
      });
      expect([route, res.statusCode]).toEqual([route, 403]);
    }
  });

  it('does not allow other sites to read answers', async () => {
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/profile',
      headers: { origin: 'https://evil.example' }
    });
    expect(res.headers).not.toHaveProperty('access-control-allow-origin');
  });
});
