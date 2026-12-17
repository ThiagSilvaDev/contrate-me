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
import type { AiRequestPolicyOverrides } from './services/ai/request-policy.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.join(repoRoot, '.env') });

export interface AppConfig {
  port: number;
  host: string;
  databasePath: string;
  artifactsDir: string;
  deepseekApiKey: string;
  deepseekBaseUrl: string;
  openaiApiKey: string;
  openaiBaseUrl: string;
  deepseekDefaultModel: ModelOption;
  deepseekDefaultReasoning: ReasoningEffort;
  /** AI request limits from `AI_*` variables; unset ones keep the client defaults. */
  aiRequestPolicy?: AiRequestPolicyOverrides;
}

/** A positive integer from the environment, or undefined when unset or invalid. */
function envInteger(name: string): number | undefined {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

export function loadConfig(): AppConfig {
  const parsedModel = AiModelSchema.safeParse(process.env.DEEPSEEK_DEFAULT_MODEL);
  // A discontinued model ID still selects its thinking level unless one is configured.
  const parsedReasoning = ReasoningEffortSchema.safeParse(
    process.env.DEEPSEEK_DEFAULT_REASONING ??
      legacyModelChoice(process.env.DEEPSEEK_DEFAULT_MODEL)?.reasoning
  );

  const dbPathRaw = process.env.DATABASE_PATH || './data/contrate-me.db';
  const artifactsRaw = process.env.ARTIFACTS_DIR || './data/artifacts';

  return {
    port: Number(process.env.PORT || 3001),
    host: process.env.HOST || '127.0.0.1',
    databasePath:
      dbPathRaw === ':memory:'
        ? ':memory:'
        : path.isAbsolute(dbPathRaw)
          ? dbPathRaw
          : path.resolve(repoRoot, dbPathRaw),
    artifactsDir: path.isAbsolute(artifactsRaw)
      ? artifactsRaw
      : path.resolve(repoRoot, artifactsRaw),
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
    }
  };
}
