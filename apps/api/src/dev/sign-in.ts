import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import type { EmailSender } from '../services/email/email-sender.js';

/** Calls the API without a network, as a signed-in person. */
export interface ApiClient {
  inject(options: InjectOptions): Promise<LightMyRequestResponse>;
  /** What a real HTTP request needs to count as this person's. */
  headers: { cookie: string; origin: string };
}

/** Keeps the emails instead of sending them. */
export class CodeInbox implements EmailSender {
  /** Codes nobody took yet. */
  readonly sent: Array<{ to: string; code: string }> = [];
  /** Addresses that got an invite, in order. */
  readonly invited: string[] = [];
  private waiting: Array<() => void> = [];

  async sendInvite({ to }: { to: string }): Promise<void> {
    this.invited.push(to);
  }

  async sendSignInCode(message: { to: string; code: string }): Promise<void> {
    this.sent.push(message);
    for (const wake of this.waiting.splice(0)) wake();
  }

  /** Takes the code sent to an address, waiting for it: codes leave after the answer. */
  async codeFor(email: string): Promise<string> {
    for (;;) {
      const index = this.sent.findIndex(({ to }) => to === email);
      if (index >= 0) return this.sent.splice(index, 1)[0]!.code;
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
  }
}

/** The `Cookie` header a browser would send after this answer. */
export function cookieOf(response: LightMyRequestResponse): string {
  return response.cookies
    .map(({ name, value }) => `${name}=${encodeURIComponent(value)}`)
    .join('; ');
}

export function clientWith(
  app: FastifyInstance,
  headers: { cookie: string; origin: string }
): ApiClient {
  return {
    headers,
    inject: async (options) =>
      await app.inject({ ...options, headers: { ...headers, ...options.headers } })
  };
}

/** Signs in with an emailed code, through the same routes as the browser. */
export async function signIn(
  app: FastifyInstance,
  inbox: CodeInbox,
  { email, appUrl }: { email: string; appUrl: string }
): Promise<ApiClient> {
  const origin = new URL(appUrl).origin;
  const post = async (path: string, payload: object) => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/auth${path}`,
      headers: { origin },
      payload
    });
    if (res.statusCode !== 200) throw new Error(`Sign-in failed on ${path}: ${res.body}`);
    return res;
  };
  await post('/email-otp/send-verification-otp', { email });
  const otp = await inbox.codeFor(email);
  return clientWith(app, {
    origin,
    cookie: cookieOf(await post('/sign-in/email-otp', { email, otp }))
  });
}
