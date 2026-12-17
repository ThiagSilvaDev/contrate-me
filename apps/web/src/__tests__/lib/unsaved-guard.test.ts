import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NavigationGuard } from '../../lib/router.svelte.js';

type Listener = (event: Event) => void;

/** The window parts the guard touches: its event listeners. */
class FakeWindow {
  listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, listener: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: Listener) {
    this.listeners.get(type)?.delete(listener);
  }
  /** Dispatches `beforeunload` and reports whether the browser would warn. */
  unload() {
    const event = { defaultPrevented: false, returnValue: undefined as unknown } as {
      defaultPrevented: boolean;
      returnValue: unknown;
      preventDefault: () => void;
    };
    event.preventDefault = () => {
      event.defaultPrevented = true;
    };
    for (const listener of this.listeners.get('beforeunload') ?? []) {
      listener(event as unknown as Event);
    }
    return event.defaultPrevented || event.returnValue !== undefined;
  }
}

const context = {
  from: { name: 'profile' },
  to: { name: 'history' },
  toPath: '/historico'
} as unknown as Parameters<NavigationGuard>[0];

async function setup() {
  vi.resetModules();
  const fakeWindow = new FakeWindow();
  const guards = new Set<NavigationGuard>();
  vi.stubGlobal('$state', <T>(value: T) => value);
  vi.stubGlobal('window', fakeWindow);
  // The router itself is covered by router-history.test.ts; here it only stores guards.
  vi.doMock('../../lib/router.svelte.js', () => ({
    router: {
      registerGuard(guard: NavigationGuard) {
        guards.add(guard);
        return () => guards.delete(guard);
      }
    }
  }));
  const { confirmDialog } = await import('../../lib/confirm.svelte.js');
  const { registerUnsavedGuard } = await import('../../lib/unsaved-guard.svelte.js');
  /** Runs every registered guard as the router would; navigation proceeds only if all allow it. */
  const navigate = async () => {
    for (const guard of guards) {
      if (!(await guard(context))) return false;
    }
    return true;
  };
  return { fakeWindow, guards, confirmDialog, registerUnsavedGuard, navigate };
}

describe('registerUnsavedGuard', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => {
    vi.doUnmock('../../lib/router.svelte.js');
    vi.unstubAllGlobals();
  });

  it('lets navigation through without asking while there are no unsaved changes', async () => {
    const { registerUnsavedGuard, navigate, confirmDialog } = await setup();
    const onLeave = vi.fn(() => false);
    registerUnsavedGuard({ isDirty: () => false, onLeave });
    expect(await navigate()).toBe(true);
    expect(onLeave).not.toHaveBeenCalled();
    expect(confirmDialog.current).toBeNull();
  });

  it('asks the confirm dialog when dirty and follows the answer', async () => {
    const { registerUnsavedGuard, navigate, confirmDialog } = await setup();
    registerUnsavedGuard({
      isDirty: () => true,
      confirm: () => ({ title: 'Sair sem salvar?', message: 'As alterações serão perdidas.' })
    });

    const cancelled = navigate();
    await Promise.resolve();
    expect(confirmDialog.current?.title).toBe('Sair sem salvar?');
    expect(confirmDialog.current?.message).toBe('As alterações serão perdidas.');
    confirmDialog.cancel();
    expect(await cancelled).toBe(false);

    const confirmed = navigate();
    await Promise.resolve();
    confirmDialog.confirm();
    expect(await confirmed).toBe(true);
  });

  it('reads dirtiness at navigation time, not at registration', async () => {
    const { registerUnsavedGuard, navigate } = await setup();
    let dirty = false;
    registerUnsavedGuard({ isDirty: () => dirty, onLeave: () => false });
    expect(await navigate()).toBe(true);
    dirty = true;
    expect(await navigate()).toBe(false);
    dirty = false;
    expect(await navigate()).toBe(true);
  });

  it('uses a custom onLeave decision, sync or async, instead of the dialog', async () => {
    const { registerUnsavedGuard, navigate, confirmDialog } = await setup();
    const onLeave = vi.fn(async () => true);
    registerUnsavedGuard({ isDirty: () => true, onLeave });
    expect(await navigate()).toBe(true);
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(confirmDialog.current).toBeNull();

    onLeave.mockResolvedValueOnce(false);
    expect(await navigate()).toBe(false);
  });

  it('warns on page unload only while there are unsaved changes', async () => {
    const { registerUnsavedGuard, fakeWindow } = await setup();
    let dirty = false;
    registerUnsavedGuard({ isDirty: () => dirty, onLeave: () => true });
    expect(fakeWindow.unload()).toBe(false);
    dirty = true;
    expect(fakeWindow.unload()).toBe(true);
  });

  it('removes both the router guard and the unload warning on cleanup', async () => {
    const { registerUnsavedGuard, fakeWindow, navigate, guards } = await setup();
    const unregister = registerUnsavedGuard({ isDirty: () => true, onLeave: () => false });
    expect(await navigate()).toBe(false);
    expect(fakeWindow.unload()).toBe(true);

    unregister();
    expect(guards.size).toBe(0);
    expect(await navigate()).toBe(true);
    expect(fakeWindow.unload()).toBe(false);
  });

  it('cleans up only its own registration when several editors are open', async () => {
    const { registerUnsavedGuard, fakeWindow, navigate } = await setup();
    const first = registerUnsavedGuard({ isDirty: () => true, onLeave: () => false });
    registerUnsavedGuard({ isDirty: () => false, onLeave: () => false });
    first();
    expect(await navigate()).toBe(true);
    expect(fakeWindow.unload()).toBe(false);
  });
});
