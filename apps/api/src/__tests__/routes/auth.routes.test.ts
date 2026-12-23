import type { LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FullProfileSchema, type Invite } from '@contrate-me/shared';
import type { AuthConfig } from '../../config.js';
import { clientWith, cookieOf, signIn } from '../../dev/sign-in.js';
import { privateLogger } from '../../logging.js';
import { grantAccess } from '../../repositories/access-repository.js';
import {
  createTestApp,
  populateTestProfile,
  TEST_ADMIN_EMAIL,
  TEST_APP_URL,
  type TestAppContext
} from '../test-helpers.js';

const GUEST = 'bruno@exemplo.com';
const STRANGER = 'estranho@exemplo.com';
const origin = TEST_APP_URL;
const SEND = '/api/auth/email-otp/send-verification-otp';
const VERIFY = '/api/auth/sign-in/email-otp';

let ctx: TestAppContext;

async function start(auth: Partial<AuthConfig> = {}): Promise<void> {
  ctx = await createTestApp({ auth });
}

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await ctx.cleanup();
});

const post = (url: string, payload: object, headers: Record<string, string> = {}, ip?: string) =>
  ctx.server.inject({
    method: 'POST',
    url,
    payload,
    headers: { origin, ...headers },
    ...(ip ? { remoteAddress: ip } : {})
  });

const sessionOf = (cookie: string) =>
  ctx.server.inject({ method: 'GET', url: '/api/session', headers: { cookie } });

/** Lets the email that leaves after the answer be sent, if there is one. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

describe('Sign-in with a code', () => {
  it('signs in an invited person once per code, with a protected cookie', async () => {
    await start();
    await grantAccess(ctx.db, GUEST, 'member');
    expect((await post(SEND, { email: 'Bruno@Exemplo.com' })).statusCode).toBe(200);
    const otp = await ctx.inbox.codeFor(GUEST);
    expect(otp).toMatch(/^\d{6}$/);

    const wrong = otp === '000000' ? '111111' : '000000';
    expect((await post(VERIFY, { email: GUEST, otp: wrong })).statusCode).toBe(400);

    const res = await post(VERIFY, { email: GUEST, otp });
    expect(res.statusCode).toBe(200);
    const [cookie] = res.cookies as Array<Record<string, unknown>>;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
    expect((await sessionOf(cookieOf(res))).json()).toMatchObject({ email: GUEST, role: 'member' });

    expect((await post(VERIFY, { email: GUEST, otp })).statusCode).toBe(400);
  });

  it('answers a stranger like an invited person, but sends nothing and creates nothing', async () => {
    await start();
    await grantAccess(ctx.db, GUEST, 'member');
    const invited = await post(SEND, { email: GUEST });
    const stranger = await post(SEND, { email: STRANGER });
    expect([stranger.statusCode, stranger.body]).toEqual([invited.statusCode, invited.body]);
    await settle();
    expect(ctx.inbox.sent.map(({ to }) => to)).toEqual([GUEST]);
    expect((await post(VERIFY, { email: STRANGER, otp: '123456' })).statusCode).toBe(400);
    expect(await ctx.db.user.count({ where: { email: STRANGER } })).toBe(0);
  });

  it('refuses a right code when the invite was removed after it was sent', async () => {
    await start();
    const invite = await grantAccess(ctx.db, GUEST, 'member');
    await post(SEND, { email: GUEST });
    const otp = await ctx.inbox.codeFor(GUEST);
    await ctx.app.inject({ method: 'DELETE', url: `/api/admin/invites/${invite.id}` });
    const res = await post(VERIFY, { email: GUEST, otp });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('NOT_INVITED');
    expect(res.cookies).toEqual([]);
    expect(await ctx.db.user.count({ where: { email: GUEST } })).toBe(0);
  });

  it('gives up on a code after three wrong guesses', async () => {
    await start();
    await grantAccess(ctx.db, GUEST, 'member');
    await post(SEND, { email: GUEST });
    const otp = await ctx.inbox.codeFor(GUEST);
    const wrong = otp === '000000' ? '111111' : '000000';
    for (let guess = 0; guess < 3; guess += 1) await post(VERIFY, { email: GUEST, otp: wrong });
    expect((await post(VERIFY, { email: GUEST, otp })).statusCode).not.toBe(200);
  });

  it('starts new people with an empty profile and the default limit', async () => {
    await start();
    const guest = await ctx.signInAs(GUEST);
    const answer = (await guest.inject({ method: 'GET', url: '/api/profile' })).json();
    // The web app checks answers against this schema.
    const profile = FullProfileSchema.parse(answer);
    expect(profile.basics).toMatchObject({ fullName: '', headline: '', summary: '' });
    expect(profile.experiences).toEqual([]);
    const settings = (await guest.inject({ method: 'GET', url: '/api/settings' })).json();
    expect(settings.monthlyLimitUsd).toBe(5);
  });
});

describe('Sessions', () => {
  it('ends at sign-out, on the server too', async () => {
    await start();
    const guest = await ctx.signInAs(GUEST);
    const out = await guest.inject({ method: 'POST', url: '/api/auth/sign-out' });
    expect(out.statusCode).toBe(200);
    expect((await sessionOf(guest.headers.cookie)).statusCode).toBe(401);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/session' })).statusCode).toBe(200);
  });

  it('stops working when it expires, and is renewed while in use', async () => {
    await start();
    const guest = await ctx.signInAs(GUEST);
    const { id: userId } = (await guest.inject({ method: 'GET', url: '/api/session' })).json();
    const expiresIn = async (days: number) =>
      ctx.db.session.updateMany({
        where: { userId },
        data: { expiresAt: new Date(Date.now() + days * 24 * 60 * 60_000) }
      });
    await expiresIn(2);
    const renewed = await guest.inject({ method: 'GET', url: '/api/session' });
    expect(renewed.statusCode).toBe(200);
    expect(renewed.cookies.length).toBeGreaterThan(0);

    // A streamed answer writes its own headers, and must send the cookie too.
    await expiresIn(2);
    const streamed = await guest.inject({
      method: 'POST',
      url: '/api/applications/chat',
      payload: { model: 'deepseek-flash', reasoning: 'off', text: 'Vaga em TypeScript.' }
    });
    expect(streamed.headers['content-type']).toContain('text/event-stream');
    expect(streamed.cookies.length).toBeGreaterThan(0);

    await expiresIn(-1);
    expect((await guest.inject({ method: 'GET', url: '/api/session' })).statusCode).toBe(401);
  });

  it('are deleted once a day after they expire, without a restart', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await start();
    await ctx.signInAs(GUEST);
    await ctx.db.session.updateMany({
      where: { user: { email: GUEST } },
      data: { expiresAt: new Date(Date.now() - 1000) }
    });
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
    await vi.waitFor(async () => {
      const left = await ctx.db.session.findMany({ include: { user: true } });
      expect(left.map(({ user }) => user.email)).toEqual([TEST_ADMIN_EMAIL]);
    });
  });

  it('refuses a cookie that was tampered with', async () => {
    await start();
    const { cookie } = ctx.app.headers;
    expect((await sessionOf(cookie.replace(/.{8}$/, 'AAAAAAA%3D'))).statusCode).toBe(401);
  });

  it('ends for someone removed, who gets their data back with a new invite', async () => {
    await start();
    const guest = await ctx.signInAs(GUEST);
    await populateTestProfile(guest);
    const invites = async () =>
      (await ctx.app.inject({ method: 'GET', url: '/api/admin/invites' })).json<Invite[]>();
    const { id } = (await invites()).find(({ email }) => email === GUEST)!;

    const removed = await ctx.app.inject({ method: 'DELETE', url: `/api/admin/invites/${id}` });
    expect(removed.json<Invite[]>().find((invite) => invite.id === id)?.status).toBe('removed');
    expect((await guest.inject({ method: 'GET', url: '/api/profile' })).statusCode).toBe(401);
    await post(SEND, { email: GUEST });
    await settle();
    expect(ctx.inbox.sent).toEqual([]);

    await ctx.app.inject({ method: 'POST', url: '/api/admin/invites', payload: { email: GUEST } });
    // The old session does not come back to life.
    expect((await guest.inject({ method: 'GET', url: '/api/profile' })).statusCode).toBe(401);
    const back = await signIn(ctx.server, ctx.inbox, { email: GUEST, appUrl: origin });
    const profile = (await back.inject({ method: 'GET', url: '/api/profile' })).json();
    expect(profile.experiences).toHaveLength(1);
  });

  it('stops the AI reply of someone who loses access', async () => {
    await start();
    const guest = await ctx.signInAs(GUEST);
    await populateTestProfile(guest);
    const rawJobText = 'Vaga para pessoa engenheira com TypeScript, Node.js e Docker em produção.';
    const { id } = (
      await guest.inject({ method: 'POST', url: '/api/applications', payload: { rawJobText } })
    ).json();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.mocked(ctx.ai.chatQuestion).mockImplementationOnce(async () => {
      await gate;
      return { reply: 'Tarde demais.' };
    });
    const turn = guest.inject({
      method: 'POST',
      url: `/api/applications/${id}/chat`,
      payload: { text: 'Como ficou?', intent: 'question' }
    });
    await vi.waitFor(() => expect(ctx.ai.chatQuestion).toHaveBeenCalled());
    const invite = await ctx.db.invite.findFirstOrThrow({ where: { email: GUEST } });
    await ctx.app.inject({ method: 'DELETE', url: `/api/admin/invites/${invite.id}` });
    release();
    expect((await turn).body).not.toContain('Tarde demais.');
    const messages = await ctx.db.applicationMessage.findMany({ where: { applicationId: id } });
    expect(messages.at(-1)?.status).toBe('interrupted');
  });
});

describe('Sign-in with Google', () => {
  const google = { clientId: 'client-id', clientSecret: 'client-secret' };

  /** Answers the token exchange as Google does; the id token carries the account. */
  function stubGoogle(email: string, claims: object = {}): void {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const idToken = [
      part({ alg: 'RS256', typ: 'JWT' }),
      part({
        iss: 'https://accounts.google.com',
        aud: google.clientId,
        sub: `google-${email}`,
        email,
        email_verified: true,
        name: 'Bruno Costa',
        iat: now,
        exp: now + 3600,
        ...claims
      }),
      'signature'
    ].join('.');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : String(input);
        expect(url).toBe('https://oauth2.googleapis.com/token');
        return Response.json({ access_token: 'a', id_token: idToken, expires_in: 3600 });
      })
    );
  }

  /** Goes to Google and comes back, as the browser does. */
  async function throughGoogle(): Promise<LightMyRequestResponse> {
    const begin = await post('/api/auth/sign-in/social', { provider: 'google', callbackURL: '/' });
    expect(begin.statusCode).toBe(200);
    const target = new URL(begin.json().url);
    expect(target.origin).toBe('https://accounts.google.com');
    expect(target.searchParams.get('redirect_uri')).toBe(`${origin}/api/auth/callback/google`);
    return ctx.server.inject({
      method: 'GET',
      url: `/api/auth/callback/google?code=c&state=${target.searchParams.get('state')}`,
      headers: { cookie: cookieOf(begin) }
    });
  }

  it('is offered only when configured', async () => {
    await start();
    const res = await post('/api/auth/sign-in/social', { provider: 'google' });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
  });

  it('lets an invited account in, joined to the one made by code', async () => {
    await start({ google });
    const options = await ctx.server.inject({ method: 'GET', url: '/api/auth/options' });
    expect(options.json()).toEqual({ google: true });
    await ctx.signInAs(GUEST);
    stubGoogle(GUEST);
    const back = await throughGoogle();
    expect(back.statusCode).toBe(302);
    expect(back.headers.location).not.toContain('error');
    const client = clientWith(ctx.server, { origin, cookie: cookieOf(back) });
    const session = await client.inject({ method: 'GET', url: '/api/session' });
    expect(session.json()).toMatchObject({ email: GUEST });
    expect(await ctx.db.user.count({ where: { email: GUEST } })).toBe(1);
  });

  it('sends a stranger back to the sign-in page without an account', async () => {
    await start({ google });
    stubGoogle(STRANGER);
    const back = await throughGoogle();
    expect(back.statusCode).toBe(302);
    expect(back.headers.location).toMatch(/^http:\/\/localhost:5173\/login\?error=NOT_INVITED&/);
    expect((await sessionOf(cookieOf(back))).statusCode).toBe(401);
    expect(await ctx.db.user.count({ where: { email: STRANGER } })).toBe(0);
    expect(await ctx.db.session.count({ where: { user: { email: STRANGER } } })).toBe(0);
  });

  it('refuses a removed person and an unverified address', async () => {
    await start({ google });
    const guest = await ctx.signInAs(GUEST);
    expect(guest).toBeDefined();
    const invite = await ctx.db.invite.findFirstOrThrow({ where: { email: GUEST } });
    await ctx.app.inject({ method: 'DELETE', url: `/api/admin/invites/${invite.id}` });
    stubGoogle(GUEST);
    const removed = await throughGoogle();
    expect(removed.headers.location).toContain('error=');
    expect((await sessionOf(cookieOf(removed))).statusCode).toBe(401);

    stubGoogle(TEST_ADMIN_EMAIL, { email_verified: false });
    const unverified = await throughGoogle();
    expect(unverified.headers.location).toContain('error=');
    expect((await sessionOf(cookieOf(unverified))).statusCode).toBe(401);
  });

  it('does not give a pending invite to an address Google did not verify', async () => {
    await start({ google });
    await grantAccess(ctx.db, GUEST, 'member');
    stubGoogle(GUEST, { email_verified: false });
    const back = await throughGoogle();
    expect(back.headers.location).toContain('error=');
    expect((await sessionOf(cookieOf(back))).statusCode).toBe(401);
    expect(await ctx.db.user.count({ where: { email: GUEST } })).toBe(0);
  });

  it('refuses an answer that no sign-in here asked for', async () => {
    await start({ google });
    stubGoogle(TEST_ADMIN_EMAIL);
    const forged = await ctx.server.inject({
      method: 'GET',
      url: '/api/auth/callback/google?code=c&state=forged'
    });
    expect(forged.headers.location).toContain('error=');
    expect(forged.cookies.some(({ name }) => name.includes('session_token'))).toBe(false);
  });
});

describe('Sign-in endpoints and limits', () => {
  it('keeps the code Google returns out of the logs', async () => {
    const lines: string[] = [];
    const logger = privateLogger({ write: (line) => void lines.push(line) });
    ctx = await createTestApp({ auth: { google: { clientId: 'id', clientSecret: 's' } }, logger });
    await ctx.server.inject('/api/auth/callback/google?code=secret-code&state=secret-state');
    expect(lines.join('')).toContain('"route":"/api/auth/*"');
    expect(lines.join('')).not.toContain('secret-');
  });

  it('serves only the endpoints the app uses', async () => {
    await start();
    for (const path of [
      '/sign-up/email',
      '/sign-in/email',
      '/update-user',
      '/change-email',
      '/delete-user',
      '/link-social',
      '/email-otp/verify-email',
      '/email-otp/reset-password',
      '/request-password-reset'
    ]) {
      const res = await ctx.app.inject({ method: 'POST', url: `/api/auth${path}`, payload: {} });
      expect([path, res.statusCode]).toEqual([path, 404]);
    }
    const listed = await ctx.app.inject({ method: 'GET', url: '/api/auth/list-sessions' });
    expect(listed.statusCode).toBe(404);
  });

  it('limits code requests by IP, whatever the forwarded headers say', async () => {
    await start();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await post(
        SEND,
        { email: `pessoa${i}@exemplo.com` },
        { 'x-forwarded-for': `203.0.113.${i}`, 'x-contrate-me-client-ip': `203.0.113.${i}` },
        '198.51.100.7'
      );
      statuses.push(res.statusCode);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    // Someone else is not affected, nor are the codes left to an address that was refused.
    const other = await post(SEND, { email: 'pessoa5@exemplo.com' }, {}, '198.51.100.8');
    expect(other.statusCode).toBe(200);
    const used = await ctx.db.signInCodeLimit.findMany({ where: { email: 'pessoa5@exemplo.com' } });
    expect(used.map(({ count }) => count)).toEqual([1, 1]);
  });

  it('takes from the browser only what the app sends', async () => {
    await start({ google: { clientId: 'id', clientSecret: 's' } });
    await grantAccess(ctx.db, GUEST, 'member');
    await post(SEND, { email: GUEST });
    const otp = await ctx.inbox.codeFor(GUEST);
    const extra = { name: 'Outra Pessoa', image: 'https://evil.example/pixel.png' };
    expect((await post(VERIFY, { email: GUEST, otp, ...extra })).statusCode).toBe(200);
    const user = await ctx.db.user.findUniqueOrThrow({ where: { email: GUEST } });
    expect(user).toMatchObject({ name: '', image: null });

    // Better Auth would also sign in with a token sent straight to it, skipping the redirect.
    const token = await post('/api/auth/sign-in/social', {
      provider: 'google',
      idToken: { token: 'forged' }
    });
    expect(new URL(token.json().url).origin).toBe('https://accounts.google.com');
  });

  it('believes the client IP reported by a trusted proxy, and only by it', async () => {
    await start({ trustedProxies: ['10.0.0.1'] });
    const ask = async (i: number, forwarded: string, ip: string) =>
      (await post(SEND, { email: `p${i}@exemplo.com` }, { 'x-forwarded-for': forwarded }, ip))
        .statusCode;
    // One client behind the proxy, forging the part of the header it controls.
    const same = [];
    for (let i = 0; i < 6; i += 1) same.push(await ask(i, `1.2.3.${i}, 198.51.100.7`, '10.0.0.1'));
    expect(same.at(-1)).toBe(429);
    expect(await ask(10, '198.51.100.9', '10.0.0.1')).toBe(200);
    // The same header straight from the internet counts for the sender's own address.
    const direct = [];
    for (let i = 20; i < 26; i += 1) direct.push(await ask(i, `198.51.100.${i}`, '192.0.2.1'));
    expect(direct.at(-1)).toBe(429);
  });

  it('limits the codes one address receives, from any number of IPs', async () => {
    await start();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const email = i % 2 ? STRANGER : STRANGER.toUpperCase();
      statuses.push((await post(SEND, { email }, {}, `198.51.100.${i}`)).statusCode);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it('still counts them after the sign-in library deletes its own expired counters', async () => {
    await start();
    const ask = async (email: string, ip: string) =>
      (await post(SEND, { email }, {}, ip)).statusCode;
    for (let i = 0; i < 5; i += 1) expect(await ask(STRANGER, `198.51.100.${i}`)).toBe(200);

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 60_000 });
    // This IP's one-minute counter expired; renewing it is what makes the library clean up.
    expect(await ask('outra@exemplo.com', '198.51.100.0')).toBe(200);
    expect(await ask(STRANGER, '198.51.100.9')).toBe(429);
  });

  it('also limits the codes one address receives in a day', async () => {
    await start();
    const began = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    const askAfter = async (minutes: number) => {
      vi.setSystemTime(began + minutes * 60_000);
      return (await post(SEND, { email: STRANGER }, {}, '198.51.100.1')).statusCode;
    };
    for (let window = 0; window < 4; window += 1) {
      for (let i = 0; i < 5; i += 1) expect(await askAfter(window * 20 + i)).toBe(200);
    }
    expect(await askAfter(80)).toBe(429);
    expect(await askAfter(23 * 60)).toBe(429);
    expect(await askAfter(24 * 60)).toBe(200);
  });
});
