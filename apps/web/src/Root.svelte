<script lang="ts">
  import { onMount } from 'svelte';
  import { LazyComponent } from './lib/lazy-component.svelte.js';
  import { onOwnerChange } from './lib/private-data.js';
  import { session } from './lib/session.svelte.js';
  import { LOGIN_PATH, loginPath, safeReturnPath } from './lib/sign-in-return.js';
  import { themeStore } from './lib/theme.svelte.js';
  import PageLoading from './layout/PageLoading.svelte';

  // The app itself is only fetched and mounted for someone signed in.
  const app = new LazyComponent(() => import('./App.svelte'));
  const login = new LazyComponent(() => import('./pages/LoginPage.svelte'));

  const screen = $derived(
    session.status === 'signed-in' ? app : session.status === 'signed-out' ? login : null
  );

  $effect(() => {
    void screen?.load();
  });

  async function start() {
    await session.load();
    const { pathname, search, origin } = window.location;
    const onLogin = pathname === LOGIN_PATH;
    if (session.status === 'signed-in' && onLogin) {
      const next = safeReturnPath(new URLSearchParams(search).get('next'), origin);
      window.location.replace(next);
    } else if (session.status === 'signed-out' && !onLogin) {
      window.history.replaceState(null, '', loginPath(pathname + search));
    }
  }

  onMount(() => {
    const cleanupTheme = themeStore.init();
    // Another tab signed out or signed someone else in: this one shows the wrong person.
    const cleanupOwner = onOwnerChange(() => {
      if (session.status === 'signed-in') window.location.reload();
    });
    void start();
    return () => {
      cleanupTheme();
      cleanupOwner();
    };
  });
</script>

{#if screen?.component}
  <screen.component />
{:else}
  <PageLoading
    failed={session.status === 'failed' || Boolean(screen?.failed)}
    onRetry={() => void (screen ? screen.load() : start())}
  />
{/if}
