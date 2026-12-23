import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../../functions/api/[[path]].js';

const env = { API_ORIGIN: 'https://api.example.com', API_PROXY_SECRET: 'shared' };
const upstream = vi.fn<(request: Request) => Promise<Response>>();

beforeEach(() => vi.stubGlobal('fetch', upstream));
afterEach(() => {
  vi.unstubAllGlobals();
  upstream.mockReset();
});

const ask = (path: string, init?: RequestInit) =>
  onRequest({ request: new Request(`https://app.example.com${path}`, init), env });

describe('Forwarding /api from Cloudflare Pages', () => {
  it('sends the request as it is, with the secret and the visitor IP', async () => {
    upstream.mockResolvedValue(new Response('{}'));
    await ask('/api/settings?a=1', {
      method: 'PUT',
      body: '{"targetPages":1}',
      headers: {
        Origin: 'https://app.example.com',
        Cookie: 'session=1',
        'CF-Connecting-IP': '198.51.100.7',
        // Whatever a visitor claims is replaced.
        'X-Contrate-Me-Visitor-Ip': '1.2.3.4',
        'X-Contrate-Me-Proxy-Secret': 'guess'
      }
    });
    const sent = upstream.mock.calls[0]![0];
    expect([sent.method, sent.url, sent.redirect]).toEqual([
      'PUT',
      'https://api.example.com/api/settings?a=1',
      'manual'
    ]);
    expect(await sent.text()).toBe('{"targetPages":1}');
    expect(Object.fromEntries(sent.headers)).toMatchObject({
      origin: 'https://app.example.com',
      cookie: 'session=1',
      'x-contrate-me-visitor-ip': '198.51.100.7',
      'x-contrate-me-proxy-secret': 'shared'
    });
  });

  it('cannot be pointed at another server', async () => {
    upstream.mockResolvedValue(new Response('{}'));
    await ask('//evil.example/api/x');
    expect(new URL(upstream.mock.calls[0]![0].url).origin).toBe(env.API_ORIGIN);
  });

  it('explains itself while the server is off, and passes on the errors of the API', async () => {
    upstream.mockResolvedValueOnce(
      new Response('<html>', { status: 530, headers: { 'Content-Type': 'text/html' } })
    );
    const off = await ask('/api/session');
    expect([off.status, await off.json()]).toEqual([
      503,
      { error: 'O servidor não respondeu. Tente de novo em instantes.' }
    ]);
    upstream.mockRejectedValueOnce(new Error('network'));
    expect((await ask('/api/session')).status).toBe(503);
    upstream.mockResolvedValueOnce(Response.json({ error: 'x' }, { status: 503 }));
    expect(await (await ask('/api/health')).json()).toEqual({ error: 'x' });
  });
});
