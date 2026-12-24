import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeHistory {
  entries = [{ path: '/', state: null as unknown }];
  index = 0;
  onPop = () => {};
  delayGo = false;
  delayed: number[] = [];
  get state() {
    return this.entries[this.index].state;
  }
  get path() {
    return this.entries[this.index].path;
  }
  replaceState(state: unknown, _unused: string, path: string | URL | null) {
    this.entries[this.index] = { path: String(path), state };
  }
  pushState(state: unknown, _unused: string, path: string | URL | null) {
    this.entries.splice(this.index + 1, Infinity, { path: String(path), state });
    this.index++;
  }
  go(delta: number) {
    if (this.delayGo) {
      this.delayed.push(delta);
      return;
    }
    const index = this.index + delta;
    if (index < 0 || index >= this.entries.length || index === this.index) return;
    this.index = index;
    queueMicrotask(() => this.onPop());
  }
}

async function setup() {
  vi.resetModules();
  const history = new FakeHistory();
  vi.stubGlobal('$state', <T>(value: T) => value);
  vi.stubGlobal('window', {
    history,
    location: {
      get pathname() {
        return history.path;
      },
      get href() {
        return history.path;
      }
    },
    addEventListener: (_event: string, listener: () => void) => {
      history.onPop = listener;
    },
    scrollTo: vi.fn()
  });
  const { router } = await import('../../lib/router.svelte.js');
  return { history, router };
}

async function flush() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

afterEach(() => vi.unstubAllGlobals());

it('opens the overview at the root and keeps the application history on its own route', async () => {
  const { history, router } = await setup();
  expect(router.current.name).toBe('overview');

  await router.navigate('/applications');
  expect(router.current.name).toBe('history');

  history.go(-1);
  await flush();
  expect(router.current.name).toBe('overview');

  await router.navigate('/overview');
  expect(router.current.name).toBe('overview');
});

it('gives each application list its own URL without shadowing application ids', async () => {
  const { history, router } = await setup();

  await router.navigate('/applications');
  expect(router.current).toEqual({ name: 'history' });

  for (const tab of ['preparation', 'tracking', 'closed', 'attention'] as const) {
    await router.navigate(`/applications/${tab}`);
    expect(router.current).toEqual({ name: 'history', tab });
  }

  // Ids and the creation page keep working next to the list URLs.
  await router.navigate('/applications/2036dc74-f017-4781-8e7f-3930ba169c70');
  expect(router.current).toEqual({
    name: 'application',
    id: '2036dc74-f017-4781-8e7f-3930ba169c70'
  });
  await router.navigate('/applications/new');
  expect(router.current.name).toBe('new-application');

  // The browser's back button returns to the previous list.
  history.go(-1);
  await flush();
  expect(router.current.name).toBe('application');
});

it('keeps the profile section in the route and replaces it without filling the history', async () => {
  const { history, router } = await setup();

  await router.navigate('/profile');
  expect(router.current).toEqual({ name: 'profile', section: undefined });

  await router.navigate('/profile?secao=habilidades');
  expect(router.current).toEqual({ name: 'profile', section: 'habilidades' });

  const entries = history.entries.length;
  await router.navigate('/profile?secao=projetos', true);
  expect(router.current).toEqual({ name: 'profile', section: 'projetos' });
  expect(history.entries.length).toBe(entries);

  // The same path with another query is a different place; the same one is a no-op.
  expect(await router.navigate('/profile?secao=projetos')).toBe(true);
  expect(history.entries.length).toBe(entries);

  await router.navigate('/profile/evidence/typescript');
  expect(router.current).toMatchObject({ name: 'profile', requirement: 'typescript' });

  await router.navigate('/profile/import');
  expect(router.current).toEqual({ name: 'profile-import' });
});

it('opens the section-order settings tab from the legacy template URL and guards tab changes', async () => {
  const { history, router } = await setup();
  await router.navigate('/template');
  expect(router.current).toEqual({ name: 'settings', tab: 'section-order' });

  const unregister = router.registerGuard(() => false);
  expect(await router.navigate('/settings')).toBe(false);
  expect(history.path).toBe('/template');

  unregister();
  expect(await router.navigate('/settings')).toBe(true);
  expect(router.current).toEqual({ name: 'settings', tab: 'general' });

  history.go(-1);
  await flush();
  expect(router.current).toEqual({ name: 'settings', tab: 'section-order' });
  expect(await router.navigate('/settings/section-order')).toBe(true);
  expect(router.current).toEqual({ name: 'settings', tab: 'section-order' });
});

it('opens the AI skills settings tab and keeps it in the browser history', async () => {
  const { history, router } = await setup();
  expect(await router.navigate('/settings')).toBe(true);
  expect(await router.navigate('/settings/ai')).toBe(true);
  expect(router.current).toEqual({ name: 'settings', tab: 'ai' });
  expect(router.path).toBe('/settings/ai');
  expect(await router.navigate('/settings/usage')).toBe(true);
  expect(router.current).toEqual({ name: 'settings', tab: 'usage' });
  expect(await router.navigate('/settings/instruction-skills/')).toBe(true);
  expect(router.current).toEqual({ name: 'settings', tab: 'instruction-skills' });
  expect(history.path).toBe('/settings/instruction-skills');

  expect(await router.navigate('/profile')).toBe(true);
  history.go(-1);
  await flush();
  expect(router.current).toEqual({ name: 'settings', tab: 'instruction-skills' });
  history.go(-1);
  await flush();
  expect(router.current).toEqual({ name: 'settings', tab: 'usage' });
  history.go(-1);
  await flush();
  expect(router.current).toEqual({ name: 'settings', tab: 'ai' });
  history.go(-1);
  await flush();
  expect(router.current).toEqual({ name: 'settings', tab: 'general' });
  history.go(3);
  await flush();
  expect(router.current).toEqual({ name: 'settings', tab: 'instruction-skills' });
  expect(history.entries.map((entry) => entry.path)).toEqual([
    '/',
    '/settings',
    '/settings/ai',
    '/settings/usage',
    '/settings/instruction-skills',
    '/profile'
  ]);
});

describe('guarded browser history', () => {
  for (const direction of ['back', 'forward'] as const) {
    for (const allowed of [true, false]) {
      it(`${allowed ? 'allows' : 'cancels'} ${direction} without changing the stack`, async () => {
        const { history, router } = await setup();
        await router.navigate('/profile');
        await router.navigate('/settings');
        if (direction === 'forward') {
          history.go(-1);
          await flush();
        }
        const before = history.entries.map((entry) => entry.path);
        const guard = vi.fn(() => allowed);
        router.registerGuard(guard);
        history.go(direction === 'back' ? -1 : 1);
        await flush();
        expect(history.path).toBe(
          direction === 'back'
            ? allowed
              ? '/profile'
              : '/settings'
            : allowed
              ? '/settings'
              : '/profile'
        );
        expect(history.entries.map((entry) => entry.path)).toEqual(before);
        expect(router.current.name).toBe(history.path.slice(1));
        expect(guard).toHaveBeenCalledTimes(1);
      });
    }
  }

  it('restores the original entry after rapid traversals during a pending guard', async () => {
    const { history, router } = await setup();
    await router.navigate('/profile');
    await router.navigate('/settings');
    let resolve!: (value: boolean) => void;
    const guard = vi.fn(
      () =>
        new Promise<boolean>((done) => {
          resolve = done;
        })
    );
    router.registerGuard(guard);
    history.go(-1);
    await flush();
    history.go(-1);
    await flush();
    resolve(false);
    await flush();
    expect(history.path).toBe('/settings');
    expect(history.entries.map((entry) => entry.path)).toEqual(['/', '/profile', '/settings']);
    expect(guard).toHaveBeenCalledTimes(1);
  });

  it('does not approve a different destination than the guard checked', async () => {
    const { history, router } = await setup();
    await router.navigate('/profile');
    await router.navigate('/settings');
    let resolve!: (value: boolean) => void;
    const guard = vi.fn(
      () =>
        new Promise<boolean>((done) => {
          resolve = done;
        })
    );
    router.registerGuard(guard);
    history.go(-1);
    await flush();
    history.go(-1);
    await flush();
    resolve(true);
    await flush();
    expect(history.path).toBe('/settings');
    expect(router.current.name).toBe('settings');
    expect(guard).toHaveBeenCalledTimes(1);
    expect(history.entries).toHaveLength(3);
  });

  it('keeps restoring when another Back occurs before restoration completes', async () => {
    vi.useFakeTimers();
    try {
      const { history, router } = await setup();
      await router.navigate('/profile');
      await router.navigate('/settings');
      const guard = vi.fn(() => false);
      router.registerGuard(guard);
      history.go(-1);
      history.delayGo = true;
      await vi.runAllTicks();
      await flush();
      expect(history.delayed).toEqual([1]);
      history.delayGo = false;
      history.go(-1);
      await vi.runAllTicks();
      history.go(history.delayed.shift()!);
      await vi.runAllTicks();
      await vi.runAllTimersAsync();
      await vi.runAllTicks();
      expect(history.path).toBe('/settings');
      expect(router.current.name).toBe('settings');
      expect(guard).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([false, true])(
    'cancels app navigation if a pop interrupts its guard (replace: %s)',
    async (replace) => {
      const { history, router } = await setup();
      await router.navigate('/profile');
      await router.navigate('/settings');
      let resolve!: (value: boolean) => void;
      router.registerGuard(
        () =>
          new Promise<boolean>((done) => {
            resolve = done;
          })
      );
      const navigation = router.navigate('/analytics', replace);
      history.go(-1);
      history.delayGo = true;
      await flush();
      expect(history.path).toBe('/profile');
      expect(history.delayed).toEqual([1]);
      resolve(true);
      expect(await navigation).toBe(false);
      expect(history.entries.map((entry) => entry.path)).toEqual(['/', '/profile', '/settings']);
      history.delayGo = false;
      history.go(history.delayed.shift()!);
      await flush();
      expect(history.path).toBe('/settings');
      expect(router.current.name).toBe('settings');
    }
  );

  it('preserves the position when replacing and handles the initial entry', async () => {
    const { history, router } = await setup();
    await router.navigate('/profile');
    await router.navigate('/settings', true);
    router.registerGuard(() => false);
    history.go(-1);
    await flush();
    expect(history.path).toBe('/settings');
    expect(history.entries.map((entry) => entry.path)).toEqual(['/', '/settings']);
  });
});

it('knows which path an entry was opened from, also after a reload', async () => {
  const { history, router } = await setup();
  expect(router.previousPath).toBeNull();
  await router.navigate('/profile');
  await router.navigate('/analytics');
  expect(router.previousPath).toBe('/profile');
  // Replacing an entry leaves the one behind it as it was.
  await router.navigate('/admin', true);
  expect(router.previousPath).toBe('/profile');

  vi.resetModules();
  const reloaded = (await import('../../lib/router.svelte.js')).router;
  expect(reloaded.previousPath).toBe('/profile');
  history.go(-1);
  await flush();
  expect([reloaded.path, reloaded.previousPath]).toEqual(['/profile', '/']);
});
