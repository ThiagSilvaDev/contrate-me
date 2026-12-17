import { DEFAULT_API_URL, DEFAULT_WEB_URL } from '@contrate-me/shared';

export interface ExtensionConfig {
  apiBaseUrl: string;
  webBaseUrl: string;
}

export const DEFAULT_CONFIG: ExtensionConfig = {
  apiBaseUrl: DEFAULT_API_URL,
  webBaseUrl: DEFAULT_WEB_URL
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

/**
 * Match pattern for the host permission that API calls to `apiBaseUrl` need, or `null` when the
 * manifest's `host_permissions` already cover it (the default local API).
 */
export function apiHostPermission(apiBaseUrl: string): string | null {
  try {
    const { protocol, hostname, port } = new URL(apiBaseUrl);
    const defaultPort = new URL(DEFAULT_CONFIG.apiBaseUrl).port;
    const isBuiltIn =
      protocol === 'http:' &&
      (hostname === '127.0.0.1' || hostname === 'localhost') &&
      port === defaultPort;
    if (isBuiltIn) return null;
    // Match patterns take a host without a port and cover every port of that host.
    return `${protocol}//${hostname}/*`;
  } catch {
    return null;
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
