export interface ExtensionConfig {
  apiBaseUrl: string;
  webBaseUrl: string;
}

export const DEFAULT_CONFIG: ExtensionConfig = {
  apiBaseUrl: 'http://127.0.0.1:3001',
  webBaseUrl: 'http://localhost:5173'
};

const STORAGE_KEY = 'contrateMeConfig';

export function normalizeBaseUrl(raw: string, fallback: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return fallback;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return fallback;
  }
}

export async function loadExtensionConfig(): Promise<ExtensionConfig> {
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const value = stored[STORAGE_KEY] as Partial<ExtensionConfig> | undefined;
    return {
      apiBaseUrl: normalizeBaseUrl(value?.apiBaseUrl ?? '', DEFAULT_CONFIG.apiBaseUrl),
      webBaseUrl: normalizeBaseUrl(value?.webBaseUrl ?? '', DEFAULT_CONFIG.webBaseUrl)
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveExtensionConfig(next: ExtensionConfig): Promise<ExtensionConfig> {
  const normalized: ExtensionConfig = {
    apiBaseUrl: normalizeBaseUrl(next.apiBaseUrl, DEFAULT_CONFIG.apiBaseUrl),
    webBaseUrl: normalizeBaseUrl(next.webBaseUrl, DEFAULT_CONFIG.webBaseUrl)
  };
  await chrome.storage.local.set({ [STORAGE_KEY]: normalized });
  return normalized;
}
