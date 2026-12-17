<script lang="ts">
  import { onMount } from 'svelte';
  import MobileHeader from './layout/MobileHeader.svelte';
  import Sidebar from './layout/Sidebar.svelte';
  import ConfirmDialog from '$lib/components/composed/ConfirmDialog.svelte';
  import * as SidebarUi from '$lib/components/ui/sidebar/index.js';
  import { Toaster } from '$lib/components/ui/sonner/index.js';
  import { appState } from './lib/app-state.svelte.js';
  import { router } from './lib/router.svelte.js';
  import { themeStore } from './lib/theme.svelte.js';
  import { LazyComponent } from './lib/lazy-component.svelte.js';
  import PageLoading from './layout/PageLoading.svelte';

  // Each page is its own chunk, fetched the first time its route opens.
  const pages = {
    overview: new LazyComponent(() => import('./pages/OverviewPage.svelte')),
    history: new LazyComponent(() => import('./pages/HistoryPage.svelte')),
    analytics: new LazyComponent(() => import('./pages/AnalyticsPage.svelte')),
    chat: new LazyComponent(() => import('./pages/ApplicationChatPage.svelte')),
    profile: new LazyComponent(() => import('./pages/ProfilePage.svelte')),
    settings: new LazyComponent(() => import('./pages/SettingsPage.svelte'))
  };

  let main = $state<HTMLElement>();

  async function navigate(path: string) {
    const navigated = await router.navigate(path);
    if (navigated) {
      main?.scrollTo({ top: 0, behavior: 'instant' });
    }
    return navigated;
  }

  $effect.pre(() => {
    void router.current;
    main?.scrollTo({ top: 0, behavior: 'instant' });
  });

  const page = $derived.by(() => {
    switch (router.current.name) {
      case 'overview':
        return pages.overview;
      case 'history':
        return pages.history;
      case 'analytics':
        return pages.analytics;
      case 'new-application':
      case 'application':
        return pages.chat;
      case 'profile':
        return pages.profile;
      case 'settings':
        return pages.settings;
      default:
        return null;
    }
  });

  $effect(() => {
    void page?.load();
  });

  const showSidebar = $derived(
    router.current.name !== 'new-application' && router.current.name !== 'application'
  );

  onMount(() => {
    const cleanupTheme = themeStore.init();
    void appState.refresh();
    void appState.loadApplications().catch(() => {});
    return cleanupTheme;
  });
</script>

<SidebarUi.Provider class="bg-background text-foreground h-full min-h-0 overflow-hidden">
  {#if showSidebar}
    <Sidebar onNavigate={navigate} />
  {/if}

  <div class="flex min-h-0 min-w-0 flex-1 flex-col">
    {#if showSidebar}
      <MobileHeader onNavigate={navigate} />
    {/if}

    <main bind:this={main} class="relative min-h-0 min-w-0 flex-1 overflow-y-auto">
      {#if page && !page.component}
        <PageLoading failed={page.failed} onRetry={() => void page.load()} />
      {:else if router.current.name === 'overview' && pages.overview.component}
        <pages.overview.component />
      {:else if router.current.name === 'history' && pages.history.component}
        <pages.history.component tab={router.current.tab ?? null} />
      {:else if router.current.name === 'analytics' && pages.analytics.component}
        <pages.analytics.component />
      {:else if (router.current.name === 'new-application' || router.current.name === 'application') && pages.chat.component}
        <!-- One page for both: a new chat keeps its state when it adopts its new id. -->
        <pages.chat.component
          applicationId={router.current.name === 'application' ? router.current.id : null}
        />
      {:else if router.current.name === 'profile' && pages.profile.component}
        <pages.profile.component />
      {:else if router.current.name === 'settings' && pages.settings.component}
        <pages.settings.component tab={router.current.tab} />
      {/if}
    </main>
  </div>
</SidebarUi.Provider>

<ConfirmDialog />
<Toaster position="bottom-right" richColors closeButton />
