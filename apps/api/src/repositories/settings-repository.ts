import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto';
import {
  DEFAULT_TARGET_PAGES,
  AiModelSchema,
  ReasoningEffortSchema,
  legacyModelChoice,
  normalizeModelChoice,
  normalizeSectionOrder,
  ResumeSectionKeySchema,
  type AdminSettings,
  type AiProvider,
  type ApiKeyStatus,
  type ModelChoice,
  type ResumeSectionKey,
  type SettingsResponse,
  type TargetPages,
  type UpdateAdminSettingsInput,
  type UpdateSettingsInput
} from '@contrate-me/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import { findAccessByUserId } from './access-repository.js';

/** App-wide settings. A user's own preferences live in `user_settings`. */
export const SETTING_KEYS = {
  deepseekApiKey: 'deepseekApiKey',
  openaiApiKey: 'openaiApiKey',
  monthlyBudgetUsd: 'monthly_budget_usd',
  defaultUserLimitUsd: 'default_user_limit_usd'
} as const;

/** Monthly USD limit of each user until an admin sets another default. */
export const INITIAL_USER_LIMIT_USD = 5;

const API_KEY_SETTINGS = {
  deepseek: SETTING_KEYS.deepseekApiKey,
  openai: SETTING_KEYS.openaiApiKey
} as const satisfies Record<AiProvider, string>;

/** Stored for a choice of "no limit" or "no target", which differs from never choosing. */
const NONE = 'none';

async function getSettingValue(db: AppDatabase, key: string): Promise<string | null> {
  const row = await db.appSetting.findUnique({ where: { key } });
  return row ? row.value : null;
}

async function setSettingValue(db: AppDatabase, key: string, value: string): Promise<void> {
  const now = new Date().toISOString();
  await db.appSetting.upsert({
    where: { key },
    create: { key, value, updatedAt: now },
    update: { value, updatedAt: now }
  });
}

async function deleteSettingValue(db: AppDatabase, key: string): Promise<void> {
  await db.appSetting.deleteMany({ where: { key } });
}

async function getUserSettings(db: AppDatabase, userId: string) {
  return await db.userSettings.findUnique({ where: { userId } });
}

function maskKey(key: string): string {
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 5)}••••••${key.slice(-4)}`;
}

/**
 * The key an admin stored. It is encrypted with `AUTH_SECRET`, so the database and its
 * backups do not give it away; after that secret changes it counts as not stored.
 */
async function findStoredApiKey(
  db: AppDatabase,
  config: AppConfig,
  provider: AiProvider
): Promise<string> {
  const encrypted = await getSettingValue(db, API_KEY_SETTINGS[provider]);
  if (!encrypted) return '';
  try {
    return await symmetricDecrypt({ key: config.auth.secret, data: encrypted });
  } catch {
    return '';
  }
}

async function storeApiKey(
  db: AppDatabase,
  config: AppConfig,
  provider: AiProvider,
  key: string
): Promise<void> {
  const encrypted = await symmetricEncrypt({ key: config.auth.secret, data: key });
  await setSettingValue(db, API_KEY_SETTINGS[provider], encrypted);
}

async function findApiKey(
  db: AppDatabase,
  config: AppConfig,
  provider: AiProvider
): Promise<{ key: string; source: ApiKeyStatus['source'] }> {
  const storedKey = await findStoredApiKey(db, config, provider);
  if (storedKey) return { key: storedKey, source: 'database' };
  const envKey = (provider === 'openai' ? config.openaiApiKey : config.deepseekApiKey).trim();
  return { key: envKey, source: envKey ? 'env' : 'none' };
}

/** The provider's key: database, then the environment; empty when there is none. */
export async function getEffectiveApiKey(
  db: AppDatabase,
  config: AppConfig,
  provider: AiProvider
): Promise<string> {
  return (await findApiKey(db, config, provider)).key;
}

async function apiKeyStatus(
  db: AppDatabase,
  config: AppConfig,
  provider: AiProvider
): Promise<ApiKeyStatus> {
  const { key, source } = await findApiKey(db, config, provider);
  return { source, masked: key ? maskKey(key) : null };
}

/** The model choice a user's new applications start with: their own, then the environment. */
export async function getEffectiveDefaultModel(
  db: AppDatabase,
  config: AppConfig,
  userId: string
): Promise<ModelChoice> {
  const stored = await getUserSettings(db, userId);
  const model = AiModelSchema.safeParse(stored?.defaultModel);
  const reasoning = ReasoningEffortSchema.safeParse(
    stored?.defaultReasoning ?? legacyModelChoice(stored?.defaultModel ?? null)?.reasoning
  );
  return normalizeModelChoice({
    model: model.success ? model.data : config.deepseekDefaultModel,
    reasoning: reasoning.success ? reasoning.data : config.deepseekDefaultReasoning
  });
}

export async function getDefaultSectionOrder(
  db: AppDatabase,
  userId: string
): Promise<ResumeSectionKey[]> {
  const stored = (await getUserSettings(db, userId))?.sectionOrderJson;
  if (!stored) {
    return normalizeSectionOrder();
  }

  try {
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) {
      return normalizeSectionOrder();
    }
    const validKeys = parsed
      .map((item) => ResumeSectionKeySchema.safeParse(item))
      .filter((result): result is { success: true; data: ResumeSectionKey } => result.success)
      .map((result) => result.data);
    return normalizeSectionOrder(validKeys);
  } catch {
    return normalizeSectionOrder();
  }
}

export async function getTargetPages(db: AppDatabase, userId: string): Promise<TargetPages> {
  const stored = (await getUserSettings(db, userId))?.targetPages;
  if (stored === NONE) return null;
  return stored === '1' ? 1 : stored === '2' ? 2 : DEFAULT_TARGET_PAGES;
}

/** A stored USD amount; `unset` when nothing valid is stored, null when it says there is none. */
async function getUsdSetting(
  db: AppDatabase,
  key: string,
  unset: number | null
): Promise<number | null> {
  const stored = (await getSettingValue(db, key))?.trim();
  if (stored === NONE) return null;
  const parsed = Number(stored || undefined);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : unset;
}

/** App-wide monthly AI spend cap in USD; null when there is none. */
export async function getMonthlyBudgetUsd(db: AppDatabase): Promise<number | null> {
  return await getUsdSetting(db, SETTING_KEYS.monthlyBudgetUsd, null);
}

/** Monthly limit of every user without one of their own; null means no limit. */
export async function getDefaultUserLimitUsd(db: AppDatabase): Promise<number | null> {
  return await getUsdSetting(db, SETTING_KEYS.defaultUserLimitUsd, INITIAL_USER_LIMIT_USD);
}

/** The monthly limit that applies to one user, in USD; null means no limit. */
export async function getUserLimitUsd(db: AppDatabase, userId: string): Promise<number | null> {
  const access = await findAccessByUserId(db, userId);
  // Removed while a request of theirs was running or waiting in line: it stops here.
  if (!access) throw new HttpError(403, 'Seu acesso ao app foi removido.');
  const { limit } = access;
  if (limit.kind === 'none') return null;
  return limit.kind === 'custom' ? limit.usd : await getDefaultUserLimitUsd(db);
}

export async function getSettingsResponse(
  db: AppDatabase,
  config: AppConfig,
  userId: string
): Promise<SettingsResponse> {
  const defaultChoice = await getEffectiveDefaultModel(db, config, userId);
  return {
    defaultModel: defaultChoice.model,
    defaultReasoning: defaultChoice.reasoning,
    defaultSectionOrder: await getDefaultSectionOrder(db, userId),
    targetPages: await getTargetPages(db, userId),
    monthlyLimitUsd: await getUserLimitUsd(db, userId),
    providers: {
      deepseek: Boolean(await getEffectiveApiKey(db, config, 'deepseek')),
      openai: Boolean(await getEffectiveApiKey(db, config, 'openai'))
    }
  };
}

export async function updateSettings(
  db: AppDatabase,
  userId: string,
  input: UpdateSettingsInput
): Promise<void> {
  const data = {
    ...(input.defaultModel ? { defaultModel: input.defaultModel } : {}),
    ...(input.defaultReasoning ? { defaultReasoning: input.defaultReasoning } : {}),
    ...(input.defaultSectionOrder !== undefined
      ? { sectionOrderJson: JSON.stringify(normalizeSectionOrder(input.defaultSectionOrder)) }
      : {}),
    ...(input.targetPages !== undefined ? { targetPages: String(input.targetPages ?? NONE) } : {}),
    updatedAt: new Date().toISOString()
  };
  await db.userSettings.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data
  });
}

/** The settings only an admin sees; the caller adds the month's spend. */
export async function getAdminSettings(
  db: AppDatabase,
  config: AppConfig
): Promise<Omit<AdminSettings, 'monthSpentUsd'>> {
  return {
    monthlyBudgetUsd: await getMonthlyBudgetUsd(db),
    defaultUserLimitUsd: await getDefaultUserLimitUsd(db),
    apiKeys: {
      deepseek: await apiKeyStatus(db, config, 'deepseek'),
      openai: await apiKeyStatus(db, config, 'openai')
    }
  };
}

export async function updateAdminSettings(
  db: AppDatabase,
  config: AppConfig,
  input: UpdateAdminSettingsInput
): Promise<void> {
  for (const key of ['monthlyBudgetUsd', 'defaultUserLimitUsd'] as const) {
    if (input[key] !== undefined) {
      await setSettingValue(db, SETTING_KEYS[key], String(input[key] ?? NONE));
    }
  }
  if (input.clearStoredApiKey) {
    await deleteSettingValue(db, API_KEY_SETTINGS[input.clearStoredApiKey]);
  }
  const deepseekKey = input.deepseekApiKey?.trim();
  if (deepseekKey) await storeApiKey(db, config, 'deepseek', deepseekKey);
  const openaiKey = input.openaiApiKey?.trim();
  if (openaiKey) await storeApiKey(db, config, 'openai', openaiKey);
}
