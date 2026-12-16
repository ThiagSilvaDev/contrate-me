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
import { appSettings } from '../db/schema.js';

export const SETTING_KEYS = {
  deepseekApiKey: 'deepseekApiKey',
  openaiApiKey: 'openaiApiKey',
  defaultModel: 'defaultModel',
  defaultReasoning: 'defaultReasoning',
  defaultSectionOrder: 'default_section_order',
  targetPages: 'target_pages'
} as const;

const API_KEY_SETTINGS = {
  deepseek: SETTING_KEYS.deepseekApiKey,
  openai: SETTING_KEYS.openaiApiKey
} as const satisfies Record<AiProvider, string>;

const NO_TARGET_PAGES = 'none';

function getSettingValue(db: AppDatabase, key: string): string | null {
  const row = db.select().from(appSettings).where(eq(appSettings.key, key)).get();
  return row ? row.value : null;
}

function setSettingValue(db: AppDatabase, key: string, value: string): void {
  const now = new Date().toISOString();
  db.insert(appSettings)
    .values({ key, value, updatedAt: now })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAt: now }
    })
    .run();
}

function deleteSettingValue(db: AppDatabase, key: string): void {
  db.delete(appSettings).where(eq(appSettings.key, key)).run();
}

function maskKey(key: string): string {
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 5)}••••••${key.slice(-4)}`;
}

function findApiKey(
  db: AppDatabase,
  config: AppConfig,
  provider: AiProvider
): { key: string; source: ApiKeyStatus['source'] } {
  const dbKey = getSettingValue(db, API_KEY_SETTINGS[provider])?.trim();
  if (dbKey) return { key: dbKey, source: 'database' };
  const envKey = (provider === 'openai' ? config.openaiApiKey : config.deepseekApiKey).trim();
  return { key: envKey, source: envKey ? 'env' : 'none' };
}

/** The provider's key: DB settings, then the environment; empty when there is none. */
export function getEffectiveApiKey(
  db: AppDatabase,
  config: AppConfig,
  provider: AiProvider
): string {
  return findApiKey(db, config, provider).key;
}

function apiKeyStatus(db: AppDatabase, config: AppConfig, provider: AiProvider): ApiKeyStatus {
  const { key, source } = findApiKey(db, config, provider);
  return { source, masked: key ? maskKey(key) : null };
}

/** The model choice new applications start with: DB settings, then the environment. */
export function getEffectiveDefaultModel(db: AppDatabase, config: AppConfig): ModelChoice {
  const storedModel = getSettingValue(db, SETTING_KEYS.defaultModel);
  const model = AiModelSchema.safeParse(storedModel);
  const reasoning = ReasoningEffortSchema.safeParse(
    getSettingValue(db, SETTING_KEYS.defaultReasoning) ?? legacyModelChoice(storedModel)?.reasoning
  );
  return normalizeModelChoice({
    model: model.success ? model.data : config.deepseekDefaultModel,
    reasoning: reasoning.success ? reasoning.data : config.deepseekDefaultReasoning
  });
}

export function getDefaultSectionOrder(db: AppDatabase): ResumeSectionKey[] {
  const stored = getSettingValue(db, SETTING_KEYS.defaultSectionOrder);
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

export function getTargetPages(db: AppDatabase): TargetPages {
  const stored = getSettingValue(db, SETTING_KEYS.targetPages);
  if (stored === NO_TARGET_PAGES) return null;
  return stored === '1' ? 1 : stored === '2' ? 2 : DEFAULT_TARGET_PAGES;
}

export function getSettingsResponse(db: AppDatabase, config: AppConfig): SettingsResponse {
  const defaultChoice = getEffectiveDefaultModel(db, config);
  return {
    defaultModel: defaultChoice.model,
    defaultReasoning: defaultChoice.reasoning,
    defaultSectionOrder: getDefaultSectionOrder(db),
    targetPages: getTargetPages(db),
    apiKeys: {
      deepseek: apiKeyStatus(db, config, 'deepseek'),
      openai: apiKeyStatus(db, config, 'openai')
    }
  };
}

export function updateSettings(
  db: AppDatabase,
  config: AppConfig,
  input: UpdateSettingsInput
): SettingsResponse {
  if (input.defaultModel) {
    setSettingValue(db, SETTING_KEYS.defaultModel, input.defaultModel);
  }
  if (input.defaultReasoning) {
    setSettingValue(db, SETTING_KEYS.defaultReasoning, input.defaultReasoning);
  }
  if (input.defaultSectionOrder !== undefined) {
    const normalized = normalizeSectionOrder(input.defaultSectionOrder);
    setSettingValue(db, SETTING_KEYS.defaultSectionOrder, JSON.stringify(normalized));
  }
  if (input.targetPages !== undefined) {
    setSettingValue(db, SETTING_KEYS.targetPages, String(input.targetPages ?? NO_TARGET_PAGES));
  }
  if (input.clearStoredApiKey) {
    deleteSettingValue(db, API_KEY_SETTINGS[input.clearStoredApiKey]);
  }
  if (input.deepseekApiKey?.trim()) {
    setSettingValue(db, SETTING_KEYS.deepseekApiKey, input.deepseekApiKey.trim());
  }
  if (input.openaiApiKey?.trim()) {
    setSettingValue(db, SETTING_KEYS.openaiApiKey, input.openaiApiKey.trim());
  }

  return getSettingsResponse(db, config);
}
