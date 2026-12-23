import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { registerProxyGuard } from '../../routes/proxy-guard.js';

const SECRET = 'a-secret-shared-with-the-web-app-host';
const CONNECTION = '172.18.0.5';

async function ask(secret: string, headers: Record<string, string>, url = '/api/visitor') {
  const app = Fastify();
  registerProxyGuard(app, secret, 'https://app.example.com');
  app.get('/api/health', async () => ({ ok: true }));
  app.get('/api/visitor', async (request) => ({ ip: request.visitorIp }));
  const res = await app.inject({ url, headers, remoteAddress: CONNECTION });
  await app.close();
  return { status: res.statusCode, body: res.json() };
}

const from = (visitorIp: string, secret = SECRET) => ({
  'x-contrate-me-proxy-secret': secret,
  'x-contrate-me-visitor-ip': visitorIp
});

describe('Requests forwarded by the web app host', () => {
  it('need the secret, except the health check', async () => {
    for (const headers of [{}, from('198.51.100.7', `${SECRET}x`), from('198.51.100.7', '')]) {
      const { status, body } = await ask(SECRET, headers);
      expect([status, body.code]).toEqual([403, 'DIRECT_ACCESS']);
    }
    expect((await ask(SECRET, {}, '/api/other')).status).toBe(403);
    expect((await ask(SECRET, {}, '/api/health')).status).toBe(200);
  });

  it('say who the visitor is', async () => {
    expect((await ask(SECRET, from('198.51.100.7'))).body.ip).toBe('198.51.100.7');
    expect((await ask(SECRET, from('2001:db8::1'))).body.ip).toBe('2001:db8::1');
    expect((await ask(SECRET, from('not an address'))).body.ip).toBe(CONNECTION);
  });

  it('are not believed while no secret is set', async () => {
    expect(await ask('', from('198.51.100.7'))).toEqual({ status: 200, body: { ip: CONNECTION } });
    expect((await ask('', from('198.51.100.7', ''))).body.ip).toBe(CONNECTION);
  });
});
