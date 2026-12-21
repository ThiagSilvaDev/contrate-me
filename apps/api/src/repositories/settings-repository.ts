import { eq } from 'drizzle-orm';
import {
  DEFAULT_TARGET_PAGES,
  AiModelSchema,
  ReasoningEffortSchema,
  legacyModelChoice,
  normalizeModelChoice,
  normalizeSectionOrder,
  ResumeSectionKeySchema,
  type AiProvider,
  type ApiKeyStatus,
  type ModelChoice,
  type ResumeSectionKey,
  type SettingsResponse,
  type TargetPages,
  type UpdateSettingsInput
} from '@contrate-me/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { firstRow } from '../db/transaction.js';
import { appSettings } from '../db/schema.js';

export const SETTING_KEYS = {
  deepseekApiKey: 'deepseekApiKey',
  openaiApiKey: 'openaiApiKey',
  defaultModel: 'defaultModel',
  defaultReasoning: 'defaultReasoning',
  defaultSectionOrder: 'default_section_order',
  targetPages: 'target_pages',
  monthlyBudgetUsd: 'monthly_budget_usd'
} as const;

const API_KEY_SETTINGS = {
  deepseek: SETTING_KEYS.deepseekApiKey,
  openai: SETTING_KEYS.openaiApiKey
} as const satisfies Record<AiProvider, string>;

const NO_TARGET_PAGES = 'none';

async function getSettingValue(db: AppDatabase, key: string): Promise<string | null> {
  const row = firstRow(await db.select().from(appSettings).where(eq(appSettings.key, key)));
  return row ? row.value : null;
}

async function setSettingValue(db: AppDatabase, key: string, value: string): Promise<void> {
  const now = new Date().toISOString();
  await db
    .insert(appSettings)
    .values({ key, value, updatedAt: now })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAt: now }
    });
}

async function deleteSettingValue(db: AppDatabase, key: string): Promise<void> {
  await db.delete(appSettings).where(eq(appSettings.key, key));
}

function maskKey(key: string): string {
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 5)}••••••${key.slice(-4)}`;
}

async function findApiKey(
  db: AppDatabase,
  config: AppConfig,
  provider: AiProvider
): Promise<{ key: string; source: ApiKeyStatus['source'] }> {
  const dbKey = (await getSettingValue(db, API_KEY_SETTINGS[provider]))?.trim();
  if (dbKey) return { key: dbKey, source: 'database' };
  const envKey = (provider === 'openai' ? config.openaiApiKey : config.deepseekApiKey).trim();
  return { key: envKey, source: envKey ? 'env' : 'none' };
}

/** The provider's key: DB settings, then the environment; empty when there is none. */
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

/** The model choice new applications start with: DB settings, then the environment. */
export async function getEffectiveDefaultModel(
  db: AppDatabase,
  config: AppConfig
): Promise<ModelChoice> {
  const storedModel = await getSettingValue(db, SETTING_KEYS.defaultModel);
  const model = AiModelSchema.safeParse(storedModel);
  const reasoning = ReasoningEffortSchema.safeParse(
    (await getSettingValue(db, SETTING_KEYS.defaultReasoning)) ??
      legacyModelChoice(storedModel)?.reasoning
  );
  return normalizeModelChoice({
    model: model.success ? model.data : config.deepseekDefaultModel,
    reasoning: reasoning.success ? reasoning.data : config.deepseekDefaultReasoning
  });
}

export async function getDefaultSectionOrder(db: AppDatabase): Promise<ResumeSectionKey[]> {
  const stored = await getSettingValue(db, SETTING_KEYS.defaultSectionOrder);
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

export async function getTargetPages(db: AppDatabase): Promise<TargetPages> {
  const stored = await getSettingValue(db, SETTING_KEYS.targetPages);
  if (stored === NO_TARGET_PAGES) return null;
  return stored === '1' ? 1 : stored === '2' ? 2 : DEFAULT_TARGET_PAGES;
}

/** Optional monthly AI spend cap in USD; null when unset or empty. */
export async function getMonthlyBudgetUsd(db: AppDatabase): Promise<number | null> {
  const stored = (await getSettingValue(db, SETTING_KEYS.monthlyBudgetUsd))?.trim();
  if (!stored) return null;
  const parsed = Number(stored);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function getSettingsResponse(
  db: AppDatabase,
  config: AppConfig
): Promise<SettingsResponse> {
  const defaultChoice = await getEffectiveDefaultModel(db, config);
  return {
    defaultModel: defaultChoice.model,
    defaultReasoning: defaultChoice.reasoning,
    defaultSectionOrder: await getDefaultSectionOrder(db),
    targetPages: await getTargetPages(db),
    monthlyBudgetUsd: await getMonthlyBudgetUsd(db),
    apiKeys: {
      deepseek: await apiKeyStatus(db, config, 'deepseek'),
      openai: await apiKeyStatus(db, config, 'openai')
    }
  };
}

export async function updateSettings(
  db: AppDatabase,
  config: AppConfig,
  input: UpdateSettingsInput
): Promise<SettingsResponse> {
  if (input.defaultModel) {
    await setSettingValue(db, SETTING_KEYS.defaultModel, input.defaultModel);
  }
  if (input.defaultReasoning) {
    await setSettingValue(db, SETTING_KEYS.defaultReasoning, input.defaultReasoning);
  }
  if (input.defaultSectionOrder !== undefined) {
    const normalized = normalizeSectionOrder(input.defaultSectionOrder);
    await setSettingValue(db, SETTING_KEYS.defaultSectionOrder, JSON.stringify(normalized));
  }
  if (input.targetPages !== undefined) {
    await setSettingValue(
      db,
      SETTING_KEYS.targetPages,
      String(input.targetPages ?? NO_TARGET_PAGES)
    );
  }
  if (input.monthlyBudgetUsd !== undefined) {
    await setSettingValue(
      db,
      SETTING_KEYS.monthlyBudgetUsd,
      input.monthlyBudgetUsd === null ? '' : String(input.monthlyBudgetUsd)
    );
  }
  if (input.clearStoredApiKey) {
    await deleteSettingValue(db, API_KEY_SETTINGS[input.clearStoredApiKey]);
  }
  if (input.deepseekApiKey?.trim()) {
    await setSettingValue(db, SETTING_KEYS.deepseekApiKey, input.deepseekApiKey.trim());
  }
  if (input.openaiApiKey?.trim()) {
    await setSettingValue(db, SETTING_KEYS.openaiApiKey, input.openaiApiKey.trim());
  }

  return await getSettingsResponse(db, config);
}
