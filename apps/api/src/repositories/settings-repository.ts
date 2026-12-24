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
  type ModelChoice,
  type ResumeSectionKey,
  type SettingsResponse,
  type TargetPages,
  type UpdateAdminSettingsInput,
  type UpdateSettingsInput
} from '@vitfolio/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import { findAccessByUserId } from './access-repository.js';

/** App-wide settings. A user's own preferences live in `user_settings`. */
export const SETTING_KEYS = {
  monthlyBudgetUsd: 'monthly_budget_usd',
  defaultUserLimitUsd: 'default_user_limit_usd'
} as const;

/** Monthly USD limit of each user until an admin sets another default. */
export const INITIAL_USER_LIMIT_USD = 5;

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

async function getUserSettings(db: AppDatabase, userId: string) {
  return await db.userSettings.findUnique({ where: { userId } });
}

/** The provider's key from the environment; empty when there is none. */
export function getConfiguredApiKey(config: AppConfig, provider: AiProvider): string {
  return (provider === 'openai' ? config.openaiApiKey : config.deepseekApiKey).trim();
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
  const stored = await getUserSettings(db, userId);
  return {
    defaultModel: defaultChoice.model,
    defaultReasoning: defaultChoice.reasoning,
    defaultSectionOrder: await getDefaultSectionOrder(db, userId),
    targetPages: await getTargetPages(db, userId),
    monthlyLimitUsd: await getUserLimitUsd(db, userId),
    providers: {
      deepseek: Boolean(getConfiguredApiKey(config, 'deepseek')),
      openai: Boolean(getConfiguredApiKey(config, 'openai'))
    },
    welcomeSeenAt: stored?.welcomeSeenAt?.toISOString() ?? null,
    firstStepsDismissedAt: stored?.firstStepsDismissedAt?.toISOString() ?? null
  };
}

export async function updateSettings(
  db: AppDatabase,
  userId: string,
  input: UpdateSettingsInput
): Promise<void> {
  const now = new Date();
  // Only what came in the input is written, so changing a preference keeps all the others.
  const data = {
    ...(input.defaultModel ? { defaultModel: input.defaultModel } : {}),
    ...(input.defaultReasoning ? { defaultReasoning: input.defaultReasoning } : {}),
    ...(input.defaultSectionOrder !== undefined
      ? { sectionOrderJson: JSON.stringify(normalizeSectionOrder(input.defaultSectionOrder)) }
      : {}),
    ...(input.targetPages !== undefined ? { targetPages: String(input.targetPages ?? NONE) } : {}),
    ...(input.welcomeSeen ? { welcomeSeenAt: now } : {}),
    ...(input.firstStepsDismissed ? { firstStepsDismissedAt: now } : {}),
    updatedAt: now.toISOString()
  };
  await db.userSettings.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data
  });
}

/** The settings only an admin sees; the caller adds the month's spend. */
export async function getAdminSettings(
  db: AppDatabase
): Promise<Omit<AdminSettings, 'monthSpentUsd'>> {
  return {
    monthlyBudgetUsd: await getMonthlyBudgetUsd(db),
    defaultUserLimitUsd: await getDefaultUserLimitUsd(db)
  };
}

export async function updateAdminSettings(
  db: AppDatabase,
  input: UpdateAdminSettingsInput
): Promise<void> {
  for (const key of ['monthlyBudgetUsd', 'defaultUserLimitUsd'] as const) {
    if (input[key] !== undefined) {
      await setSettingValue(db, SETTING_KEYS[key], String(input[key] ?? NONE));
    }
  }
}
