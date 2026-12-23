import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { emailOTP } from 'better-auth/plugins';
import {
  EmailSchema,
  NOT_INVITED_CODE,
  SIGN_IN_CODE_LENGTH,
  type SessionUser,
  type SignInOptions
} from '@contrate-me/shared';
import type { AuthConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import * as accessRepo from '../repositories/access-repository.js';
import type { EmailSender } from './email/email-sender.js';
import { SIGN_IN_CODE_MINUTES } from './email/smtp-email-sender.js';

export const AUTH_BASE_PATH = '/api/auth';
const NOT_INVITED_MESSAGE = 'Este e-mail não tem convite. Fale com quem administra o app.';

/** Carries the IP Fastify resolved to Better Auth; a value sent by a client is overwritten. */
const CLIENT_IP_HEADER = 'x-contrate-me-client-ip';

/** Codes one address may receive, whatever IPs ask for them: guessing and flooding both stop. */
const CODES_PER_EMAIL = { windowMs: 15 * 60_000, max: 5 };

/** How stale "last seen" may get, so that not every request writes to the database. */
const LAST_SEEN_STEP_MS = 5 * 60_000;

const SEND_CODE_PATH = '/email-otp/send-verification-otp';

/**
 * The only Better Auth endpoints the app serves. Anything else it ships (account linking,
 * profile updates, password reset…) answers 404, so it cannot be a way around invites.
 */
const ENDPOINTS = new Set([
  `POST ${SEND_CODE_PATH}`,
  'POST /sign-in/email-otp',
  'POST /sign-in/social',
  'GET /callback/google',
  'POST /sign-out'
]);

export interface AuthServiceDeps {
  db: AppDatabase;
  config: AuthConfig;
  email: EmailSender;
  logError?: (err: unknown, message: string) => void;
  /** Refused sign-ins, which anyone can cause; a real failure also answers 500. */
  logRefusal?: (message: string) => void;
}

/** What people read when a sign-in fails; Better Auth's own messages are in English. */
const ERROR_MESSAGES: Record<string, string> = {
  INVALID_OTP: 'Código incorreto. Confira os números e tente de novo.',
  OTP_EXPIRED: 'Este código não vale mais. Peça outro.',
  TOO_MANY_ATTEMPTS: 'Muitas tentativas com este código. Peça outro.',
  INVALID_EMAIL: 'Informe um e-mail válido.',
  [NOT_INVITED_CODE]: NOT_INVITED_MESSAGE
};

async function toHttpError(response: Response): Promise<HttpError> {
  const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === 'string' ? body.code : undefined;
  const fallback =
    response.status === 429
      ? 'Muitas tentativas. Espere um minuto e tente de novo.'
      : 'Não foi possível entrar. Tente de novo.';
  return new HttpError(response.status, (code && ERROR_MESSAGES[code]) || fallback, { code });
}

function createAuth({ db, config, email, logError, logRefusal }: AuthServiceDeps) {
  const assertInvited = async (address: string): Promise<void> => {
    if (!(await accessRepo.findActiveAccess(db, address))) {
      throw new APIError('FORBIDDEN', { code: NOT_INVITED_CODE, message: NOT_INVITED_MESSAGE });
    }
  };

  return betterAuth({
    appName: 'Contrate-me',
    baseURL: config.appUrl,
    basePath: AUTH_BASE_PATH,
    secret: config.secret,
    trustedOrigins: [new URL(config.appUrl).origin],
    database: prismaAdapter(db, { provider: 'postgresql' }),
    telemetry: { enabled: false },
    logger: { level: 'error', log: () => logRefusal?.('Sign-in failed') },
    // Refused sign-ins return to the sign-in page with `?error=<code>`.
    onAPIError: { errorURL: `${config.appUrl}/login` },
    socialProviders: config.google
      ? { google: { ...config.google, prompt: 'select_account' } }
      : {},
    account: { encryptOAuthTokens: true },
    session: { expiresIn: 7 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 60,
      customRules: {
        [SEND_CODE_PATH]: { window: 60, max: 5 },
        '/sign-in/email-otp': { window: 60, max: 10 },
        '/sign-in/social': { window: 60, max: 10 }
      }
    },
    advanced: {
      cookiePrefix: 'contrate-me',
      useSecureCookies: new URL(config.appUrl).protocol === 'https:',
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] }
    },
    // Both methods end here, so neither can create an account or a session without an invite.
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            await assertInvited(user.email);
            return { data: { ...user, email: user.email.toLowerCase() } };
          }
        }
      },
      session: {
        create: {
          before: async (session) => {
            const user = await db.user.findUnique({ where: { id: session.userId } });
            await assertInvited(user?.email ?? '');
            return { data: session };
          }
        }
      }
    },
    plugins: [
      emailOTP({
        otpLength: SIGN_IN_CODE_LENGTH,
        expiresIn: SIGN_IN_CODE_MINUTES * 60,
        allowedAttempts: 3,
        storeOTP: 'hashed',
        // Not awaited: the answer must not take longer for an invited address.
        sendVerificationOTP: async ({ email: to, otp }) => {
          void accessRepo
            .findActiveAccess(db, to)
            .then((access) => (access ? email.sendSignInCode({ to, code: otp }) : undefined))
            .catch((err: unknown) => logError?.(err, 'Could not send the sign-in code'));
        }
      })
    ]
  });
}

export interface AuthRequest {
  method: string;
  /** Path and query of the request, starting with `/api/auth`. */
  url: string;
  headers: Headers;
  body: unknown;
  clientIp: string;
}

/** Sign-in, sign-out and sessions, over Better Auth. */
export class AuthService {
  private readonly auth: ReturnType<typeof createAuth>;
  /** When each user's "last seen" was last written. */
  private readonly lastSeen = new Map<string, number>();

  constructor(private readonly deps: AuthServiceDeps) {
    this.auth = createAuth(deps);
  }

  options(): SignInOptions {
    return { google: this.deps.config.google !== null };
  }

  /**
   * The signed-in user, only while their invite stands, and the cookies to send back: a
   * session in use is renewed, so its cookie must be too.
   */
  async currentUser(headers: Headers): Promise<{ user: SessionUser | null; cookies: string[] }> {
    const { response: session, headers: answer } = await this.auth.api.getSession({
      headers,
      returnHeaders: true
    });
    const cookies = answer.getSetCookie();
    const access = session && (await accessRepo.findActiveAccess(this.deps.db, session.user.email));
    if (!session || !access) return { user: null, cookies };
    const { id, email, name } = session.user;
    await this.recordLastSeen(id);
    return { user: { id, email, name, role: access.role }, cookies };
  }

  private async recordLastSeen(userId: string, now = Date.now()): Promise<void> {
    if (now - (this.lastSeen.get(userId) ?? 0) < LAST_SEEN_STEP_MS) return;
    this.lastSeen.set(userId, now);
    await accessRepo.recordLastSeen(this.deps.db, userId, new Date(now));
  }

  /** Answers one of the `ENDPOINTS`; null for any other path. */
  async handle({ method, url, headers, body, clientIp }: AuthRequest): Promise<Response | null> {
    const target = new URL(url, this.deps.config.appUrl);
    const path = target.pathname.slice(AUTH_BASE_PATH.length);
    if (!ENDPOINTS.has(`${method} ${path}`)) return null;
    // Codes are only for signing in; Better Auth would also send password reset ones.
    let payload = body;
    if (path === SEND_CODE_PATH) {
      const { email } = (body ?? {}) as { email?: unknown };
      if (!(await this.allowCode(email))) {
        throw new HttpError(429, 'Muitos códigos pedidos para este e-mail. Tente mais tarde.');
      }
      payload = { email, type: 'sign-in' };
    }
    headers.set(CLIENT_IP_HEADER, clientIp);
    // The body is serialized again, so what the request said about it no longer applies.
    headers.delete('content-length');
    headers.set('content-type', 'application/json');
    const response = await this.auth.handler(
      new Request(target, {
        method,
        headers,
        ...(method === 'POST' ? { body: JSON.stringify(payload ?? {}) } : {})
      })
    );
    if (response.status >= 400) throw await toHttpError(response);
    return response;
  }

  /** Whether another code may go to this address now. */
  private async allowCode(raw: unknown): Promise<boolean> {
    const email = EmailSchema.safeParse(raw);
    // An invalid address is refused by the endpoint itself.
    if (!email.success) return true;
    return await accessRepo.consumeRateLimit(
      this.deps.db,
      accessRepo.codeRateLimitKey(email.data),
      CODES_PER_EMAIL
    );
  }

  async purgeExpired(): Promise<void> {
    await accessRepo.deleteExpiredAuthRecords(this.deps.db);
  }
}
