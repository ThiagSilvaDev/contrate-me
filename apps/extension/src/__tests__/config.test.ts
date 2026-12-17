import { DEFAULT_API_URL, DEFAULT_WEB_URL } from '@contrate-me/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiHostPermission,
  DEFAULT_CONFIG,
  loadExtensionConfig,
  saveExtensionConfig
} from '../config.js';
import { installChromeMock } from './chrome-mock.js';

let mock: ReturnType<typeof installChromeMock>;

beforeEach(() => {
  mock = installChromeMock();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('extension config', () => {
  it('defaults to the shared local URLs', async () => {
    expect(DEFAULT_CONFIG).toEqual({ apiBaseUrl: DEFAULT_API_URL, webBaseUrl: DEFAULT_WEB_URL });
    expect(await loadExtensionConfig()).toEqual(DEFAULT_CONFIG);
  });

  it('saves normalized URLs and loads them back', async () => {
    const saved = await saveExtensionConfig({
      apiBaseUrl: ' https://api.example.dev/base/// ',
      webBaseUrl: 'javascript:alert(1)'
    });

    expect(saved).toEqual({
      apiBaseUrl: 'https://api.example.dev/base',
      webBaseUrl: DEFAULT_WEB_URL
    });
    expect(await loadExtensionConfig()).toEqual(saved);
  });

  it('repairs invalid stored values', async () => {
    mock.storage.set('contrateMeConfig', { apiBaseUrl: 'not a url', webBaseUrl: 42 });
    expect(await loadExtensionConfig()).toEqual(DEFAULT_CONFIG);
  });

  it('falls back to defaults when storage fails', async () => {
    mock.chrome.storage.local.get.mockRejectedValue(new Error('storage unavailable'));
    expect(await loadExtensionConfig()).toEqual(DEFAULT_CONFIG);
  });
});

describe('apiHostPermission', () => {
  it('needs no extra permission for the built-in local API', () => {
    expect(apiHostPermission('http://127.0.0.1:3001')).toBeNull();
    expect(apiHostPermission('http://localhost:3001/')).toBeNull();
  });

  it('asks for the host of any other API URL', () => {
    expect(apiHostPermission('http://localhost:4000')).toBe('http://localhost/*');
    expect(apiHostPermission('https://api.example.dev/base')).toBe('https://api.example.dev/*');
    expect(apiHostPermission('not a url')).toBeNull();
  });
});
