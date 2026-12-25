import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InviteRequest, InviteResult } from '@vitfolio/shared';
import {
  createTestApp,
  TEST_ADMIN_EMAIL,
  TEST_APP_URL,
  type TestAppContext
} from '../test-helpers.js';

const GUEST = 'bruno@exemplo.com';
const HOUR = 60 * 60_000;

describe('Requests for an invite', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await ctx.cleanup();
  });

  /** Sent like the public page does, without a session. */
  const ask = (payload: object, ip = '198.51.100.7') =>
    ctx.server.inject({
      method: 'POST',
      url: '/api/invite-requests',
      payload,
      headers: { origin: TEST_APP_URL },
      remoteAddress: ip
    });
  const waiting = async () =>
    (await ctx.app.inject({ method: 'GET', url: '/api/admin/invite-requests' })).json<
      InviteRequest[]
    >();
  const emails = async () => (await waiting()).map(({ email }) => email);
  const invite = (email: string) =>
    ctx.app.inject({ method: 'POST', url: '/api/admin/invites', payload: { email } });

  it('keeps one request per email, in the order they came', async () => {
    expect((await ask({ email: ' Bruno@Exemplo.com ' })).statusCode).toBe(204);
    const [first] = await waiting();
    expect(first!.email).toBe(GUEST);
    expect(Date.now() - Date.parse(first!.requestedAt)).toBeLessThan(60_000);

    await ask({ email: 'ana@exemplo.com' });
    await ask({ email: GUEST });
    expect(await emails()).toEqual([GUEST, 'ana@exemplo.com']);
    expect((await waiting())[0]).toEqual(first);
  });

  it('refuses what is not an email, and stores nothing', async () => {
    for (const payload of [{}, { email: 'nada' }, { email: ['a@exemplo.com'] }]) {
      const res = await ask(payload);
      expect([res.statusCode, res.json().error]).toEqual([400, 'Informe um e-mail válido.']);
    }
    expect(await waiting()).toEqual([]);
  });

  it('answers the same to everyone, but stores only who has no access', async () => {
    const answers = [
      await ask({ email: GUEST }),
      await ask({ email: GUEST }),
      await ask({ email: TEST_ADMIN_EMAIL }),
      await ask({ email: 'robo@exemplo.com', website: 'https://spam.example' })
    ];
    expect(answers.map(({ statusCode, body }) => [statusCode, body])).toEqual(
      answers.map(() => [204, ''])
    );
    expect(await emails()).toEqual([GUEST]);
  });

  it('limits the requests of one IP, and of everyone together in a day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const askMany = async (count: number, ip: (index: number) => string) => {
      const statuses = new Set<number>();
      for (let i = 0; i < count; i += 1) {
        statuses.add((await ask({ email: GUEST }, ip(i))).statusCode);
      }
      return [...statuses];
    };
    expect(await askMany(10, () => '198.51.100.7')).toEqual([204]);
    const refused = await ask({ email: 'ana@exemplo.com' });
    expect(refused.statusCode).toBe(429);
    expect(refused.json().error).toBe('Muitos pedidos agora. Tente de novo mais tarde.');
    expect((await ask({ email: GUEST }, '198.51.100.8')).statusCode).toBe(204);

    vi.setSystemTime(Date.now() + HOUR);
    expect((await ask({ email: GUEST })).statusCode).toBe(204);

    // 12 were accepted until here.
    expect(await askMany(188, (index) => `203.0.113.${index}`)).toEqual([204]);
    expect((await ask({ email: GUEST }, '192.0.2.1')).statusCode).toBe(429);
    vi.setSystemTime(Date.now() + 24 * HOUR);
    expect((await ask({ email: GUEST }, '192.0.2.1')).statusCode).toBe(204);
  });

  it('goes away when the person is invited, or when an admin discards it', async () => {
    await ask({ email: GUEST });
    await ask({ email: 'ana@exemplo.com' });
    const invited = await invite(GUEST);
    expect(invited.json<InviteResult>().emailSent).toBe(true);
    const [ana, ...others] = await waiting();
    expect([ana!.email, others]).toEqual(['ana@exemplo.com', []]);

    const discard = () =>
      ctx.app.inject({ method: 'DELETE', url: `/api/admin/invite-requests/${ana!.id}` });
    expect((await discard()).json()).toEqual([]);
    // Another admin may have discarded it first.
    expect((await discard()).statusCode).toBe(200);
    await ask({ email: 'ana@exemplo.com' });
    expect(await emails()).toEqual(['ana@exemplo.com']);
  });

  it('is deleted with everything else of a removed person', async () => {
    await ctx.signInAs(GUEST);
    const { id } = await ctx.db.invite.findUniqueOrThrow({ where: { email: GUEST } });
    const remove = (suffix = '') =>
      ctx.app.inject({ method: 'DELETE', url: `/api/admin/invites/${id}${suffix}` });
    await remove();
    // Without access, the person may ask to come back.
    await ask({ email: GUEST });
    expect(await emails()).toEqual([GUEST]);
    expect((await remove('/data')).statusCode).toBe(200);
    expect(await waiting()).toEqual([]);
  });
});
