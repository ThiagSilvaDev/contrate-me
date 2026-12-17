import { vi } from 'vitest';

/** A minimal in-memory `chrome` global for background and config tests. */
export function installChromeMock(options: { extensionId?: string } = {}) {
  const storage = new Map<string, unknown>();
  const listeners: {
    message?: (message: unknown, sender: { id?: string }, respond: (r: unknown) => void) => unknown;
  } = {};

  const chromeMock = {
    runtime: {
      id: options.extensionId ?? 'test-extension-id',
      onInstalled: { addListener: vi.fn() },
      onMessage: {
        addListener: vi.fn((callback: typeof listeners.message) => {
          listeners.message = callback;
        })
      },
      sendMessage: vi.fn()
    },
    storage: {
      local: {
        get: vi.fn(async (key: string) =>
          storage.has(key) ? { [key]: structuredClone(storage.get(key)) } : {}
        ),
        set: vi.fn(async (items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items))
            storage.set(key, structuredClone(value));
        })
      }
    },
    tabs: {
      create: vi.fn(async (props: { url: string }) => ({ id: 99, url: props.url })),
      query: vi.fn(async () => [])
    },
    action: {
      setBadgeText: vi.fn(async () => undefined),
      setBadgeBackgroundColor: vi.fn(async () => undefined)
    },
    notifications: { create: vi.fn(async () => 'notification-id') },
    scripting: { executeScript: vi.fn(async () => []) },
    contextMenus: {
      removeAll: vi.fn(),
      create: vi.fn(),
      onClicked: { addListener: vi.fn() }
    },
    permissions: { request: vi.fn(async () => true), contains: vi.fn(async () => true) }
  };

  vi.stubGlobal('chrome', chromeMock);
  return { chrome: chromeMock, storage, listeners };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}
