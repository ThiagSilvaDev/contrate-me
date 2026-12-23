import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  DEFAULT_MODEL_CHOICE,
  AiModelSchema,
  ReasoningEffortSchema,
  legacyModelChoice,
  type ModelOption,
  type ReasoningEffort
} from '@contrate-me/shared';
import { StartupError } from './lib/startup-error.js';
import type { AiRequestPolicyOverrides } from './services/ai/request-policy.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.join(repoRoot, '.env') });

/**
 * The Postgres server started by `mise run db:up` (compose.yaml). Changing its port, user
 * or password there (`POSTGRES_*`) needs a matching `DATABASE_URL` in `.env`.
 */
export const DEFAULT_DATABASE_URL = 'postgres://contrate_me:contrate_me@127.0.0.1:5432/contrate_me';

/** Default retention window for `ai_calls` rows before the daily cleanup purges them. */
export const DEFAULT_AI_USAGE_RETENTION_MONTHS = 12;

/** Where the web app is served, and the origin its requests come from. */
export const DEFAULT_APP_URL = 'http://localhost:5173';

/** Shortest secret that may sign session cookies. */
const MIN_AUTH_SECRET_LENGTH = 32;

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
}

export interface SmtpConfig {
  /** `smtp://` or `smtps://` URL with the credentials. */
  url: string;
  /** Sender address, such as `Contrate-me <login@example.com>`. */
  from: string;
}

/** Sign-in and access settings. */
export interface AuthConfig {
  /** Public origin of the app, without a trailing slash. The API is reached at `<appUrl>/api`. */
  appUrl: string;
  /** Signs session cookies. */
  secret: string;
  /** The first admin; always invited. Empty when unset. */
  adminEmail: string;
  /** Null hides Google sign-in. */
  google: GoogleConfig | null;
  /** Null when email is not configured. */
  smtp: SmtpConfig | null;
  /** Proxy addresses or CIDR ranges allowed to report the client's IP. */
  trustedProxies: string[];
}

export interface AppConfig {
  port: number;
  host: string;
  /** `postgres://…` connection string for the Postgres database. */
  databaseUrl: string;
  artifactsDir: string;
  auth: AuthConfig;
  deepseekApiKey: string;
  deepseekBaseUrl: string;
  openaiApiKey: string;
  openaiBaseUrl: string;
  deepseekDefaultModel: ModelOption;
  deepseekDefaultReasoning: ReasoningEffort;
  /** AI request limits from `AI_*` variables; unset ones keep the client defaults. */
  aiRequestPolicy?: AiRequestPolicyOverrides;
  /** Months to retain `ai_calls` rows; defaults to 12 (`AI_USAGE_RETENTION_MONTHS`). */
  aiUsageRetentionMonths?: number;
}

/** A positive integer from the environment, or undefined when unset or invalid. */
function envInteger(name: string): number | undefined {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

const env = (name: string): string => (process.env[name] ?? '').trim();

function loadAuthConfig(): AuthConfig {
  const clientId = env('GOOGLE_CLIENT_ID');
  const clientSecret = env('GOOGLE_CLIENT_SECRET');
  const smtpUrl = env('SMTP_URL');
  const from = env('EMAIL_FROM');
  return {
    appUrl: (env('APP_URL') || DEFAULT_APP_URL).replace(/\/+$/, ''),
    secret: env('AUTH_SECRET'),
    adminEmail: env('ADMIN_EMAIL').toLowerCase(),
    google: clientId && clientSecret ? { clientId, clientSecret } : null,
    smtp: smtpUrl && from ? { url: smtpUrl, from } : null,
    trustedProxies: env('TRUSTED_PROXIES')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  };
}

export function isLoopbackUrl(url: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
}

/**
 * Refuses settings that would make sign-in unsafe or impossible. The server always runs
 * it; only the entry points in `src/dev`, which are not part of the build, skip it.
 */
export function assertProductionConfig({ auth }: AppConfig): void {
  const problems: string[] = [];
  if (!URL.canParse(auth.appUrl)) {
    problems.push('APP_URL must be the full address of the app, such as https://app.example.com.');
  } else {
    const { origin, protocol } = new URL(auth.appUrl);
    if (origin !== auth.appUrl) problems.push('APP_URL must not have a path.');
    if (protocol !== 'https:' && !isLoopbackUrl(auth.appUrl)) {
      problems.push('APP_URL must use https.');
    }
  }
  if (auth.secret.length < MIN_AUTH_SECRET_LENGTH) {
    problems.push(
      `AUTH_SECRET must have at least ${MIN_AUTH_SECRET_LENGTH} characters (try \`openssl rand -base64 32\`).`
    );
  }
  if (!auth.smtp) problems.push('SMTP_URL and EMAIL_FROM are required to send sign-in codes.');
  // The API itself has no https, so a proxy is in front of it.
  if (auth.appUrl.startsWith('https:') && auth.trustedProxies.length === 0) {
    problems.push(
      'TRUSTED_PROXIES must have the address of the proxy; without it everyone shares one sign-in limit.'
    );
  }
  if (problems.length > 0) {
    throw new StartupError(`Invalid configuration:\n- ${problems.join('\n- ')}`);
  }
}

export function loadConfig(): AppConfig {
  const parsedModel = AiModelSchema.safeParse(process.env.DEEPSEEK_DEFAULT_MODEL);
  // A discontinued model ID still selects its thinking level unless one is configured.
  const parsedReasoning = ReasoningEffortSchema.safeParse(
    process.env.DEEPSEEK_DEFAULT_REASONING ??
      legacyModelChoice(process.env.DEEPSEEK_DEFAULT_MODEL)?.reasoning
  );

  const artifactsRaw = process.env.ARTIFACTS_DIR || './data/artifacts';

  return {
    port: Number(process.env.PORT || 3001),
    host: process.env.HOST || '127.0.0.1',
    databaseUrl: process.env.DATABASE_URL || DEFAULT_DATABASE_URL,
    artifactsDir: path.isAbsolute(artifactsRaw)
      ? artifactsRaw
      : path.resolve(repoRoot, artifactsRaw),
    auth: loadAuthConfig(),
    deepseekApiKey: (process.env.DEEPSEEK_API_KEY || '').trim(),
    deepseekBaseUrl: (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(
      /\/+$/,
      ''
    ),
    openaiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
    openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    deepseekDefaultModel: parsedModel.success ? parsedModel.data : DEFAULT_MODEL_CHOICE.model,
    deepseekDefaultReasoning: parsedReasoning.success
      ? parsedReasoning.data
      : DEFAULT_MODEL_CHOICE.reasoning,
    aiRequestPolicy: {
      directTimeoutMs: envInteger('AI_TIMEOUT_MS'),
      thinkingTimeoutMs: envInteger('AI_THINKING_TIMEOUT_MS'),
      // Zero turns the SDK retries off, so it is accepted here.
      maxRetries: process.env.AI_MAX_RETRIES === '0' ? 0 : envInteger('AI_MAX_RETRIES'),
      maxAttempts: envInteger('AI_MAX_ATTEMPTS')
    },
    aiUsageRetentionMonths:
      envInteger('AI_USAGE_RETENTION_MONTHS') ?? DEFAULT_AI_USAGE_RETENTION_MONTHS
  };
}
