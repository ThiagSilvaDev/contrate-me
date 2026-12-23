<script lang="ts">
  import { onMount } from 'svelte';
  import MobileHeader from './layout/MobileHeader.svelte';
  import Sidebar from './layout/Sidebar.svelte';
  import ConfirmDialog from '$lib/components/composed/ConfirmDialog.svelte';
  import Modal from '$lib/components/composed/Modal.svelte';
  import * as SidebarUi from '$lib/components/ui/sidebar/index.js';
  import { Toaster } from '$lib/components/ui/sonner/index.js';
  import { appState } from './lib/app-state.svelte.js';
  import { session } from './lib/session.svelte.js';
  import { router, type RouteMatch } from './lib/router.svelte.js';
  import { LazyComponent } from './lib/lazy-component.svelte.js';
  import PageLoading from './layout/PageLoading.svelte';

  // Each page is its own chunk, fetched the first time its route opens.
  const pages = {
    overview: new LazyComponent(() => import('./pages/OverviewPage.svelte')),
    history: new LazyComponent(() => import('./pages/HistoryPage.svelte')),
    analytics: new LazyComponent(() => import('./pages/AnalyticsPage.svelte')),
    chat: new LazyComponent(() => import('./pages/ApplicationChatPage.svelte')),
    profile: new LazyComponent(() => import('./pages/ProfilePage.svelte')),
    admin: new LazyComponent(() => import('./pages/AdminPage.svelte')),
    settings: new LazyComponent(() => import('./pages/SettingsPage.svelte'))
  };

  type BackgroundRoute = Exclude<RouteMatch, { name: 'settings' }>;

  let main = $state<HTMLElement>();
  let backgroundRoute = $state<BackgroundRoute>(
    router.current.name === 'settings' ? { name: 'overview' } : router.current
  );
  let backgroundPath = $state<string>(router.current.name === 'settings' ? '/' : router.path);

  const isSettingsOpen = $derived(router.current.name === 'settings');

  async function navigate(path: string) {
    const navigated = await router.navigate(path);
    if (navigated && router.current.name !== 'settings') {
      main?.scrollTo({ top: 0, behavior: 'instant' });
    }
    return navigated;
  }

  function closeSettings() {
    void router.navigate(backgroundPath);
  }

  $effect.pre(() => {
    const route = router.current;
    const currentPath = router.path;
    if (route.name !== 'settings') {
      const pathChanged = currentPath !== backgroundPath;
      backgroundRoute = route;
      backgroundPath = currentPath;
      if (pathChanged) {
        main?.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
  });

  /** The admin page is only for admins; the API refuses its requests from anyone else. */
  const shownRoute = $derived<BackgroundRoute>(
    backgroundRoute.name === 'admin' && !session.isAdmin ? { name: 'overview' } : backgroundRoute
  );

  const backgroundPage = $derived.by(() => {
    switch (shownRoute.name) {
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
      case 'admin':
        return pages.admin;
      default:
        return null;
    }
  });

  $effect(() => {
    void backgroundPage?.load();
  });

  $effect(() => {
    if (isSettingsOpen) {
      void pages.settings.load();
    }
  });

  const showSidebar = $derived(
    shownRoute.name !== 'new-application' && shownRoute.name !== 'application'
  );

  onMount(() => {
    void appState.refresh();
    void appState.loadApplications().catch(() => {});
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
      {#if backgroundPage && !backgroundPage.component}
        <PageLoading failed={backgroundPage.failed} onRetry={() => void backgroundPage.load()} />
      {:else if shownRoute.name === 'overview' && pages.overview.component}
        <pages.overview.component />
      {:else if shownRoute.name === 'history' && pages.history.component}
        <pages.history.component tab={shownRoute.tab ?? null} />
      {:else if shownRoute.name === 'analytics' && pages.analytics.component}
        <pages.analytics.component />
      {:else if (shownRoute.name === 'new-application' || shownRoute.name === 'application') && pages.chat.component}
        <!-- One page for both: a new chat keeps its state when it adopts its new id. -->
        <pages.chat.component
          applicationId={shownRoute.name === 'application' ? shownRoute.id : null}
        />
      {:else if shownRoute.name === 'profile' && pages.profile.component}
        <pages.profile.component />
      {:else if shownRoute.name === 'admin' && pages.admin.component}
        <pages.admin.component />
      {/if}
    </main>
  </div>
</SidebarUi.Provider>

{#if router.current.name === 'settings'}
  {#if pages.settings.component}
    <pages.settings.component tab={router.current.tab} onClose={closeSettings} />
  {:else if pages.settings.failed}
    <Modal open={true} onClose={closeSettings} maxWidthClass="max-w-md">
      <PageLoading failed={true} onRetry={() => void pages.settings.load()} />
    </Modal>
  {/if}
{/if}

<ConfirmDialog />
<Toaster position="bottom-right" richColors closeButton />
