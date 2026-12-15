<script lang="ts">
  import { onMount } from 'svelte';
  import MobileHeader from './components/layout/MobileHeader.svelte';
  import Sidebar from './components/layout/Sidebar.svelte';
  import ConfirmDialog from './components/ui/ConfirmDialog.svelte';
  import * as SidebarUi from '$lib/components/ui/sidebar/index.js';
  import { Toaster } from '$lib/components/ui/sonner/index.js';
  import { appState } from './lib/app-state.svelte.js';
  import { router } from './lib/router.svelte.js';
  import { themeStore } from './lib/theme.svelte.js';
  import AnalyticsPage from './pages/AnalyticsPage.svelte';
  import ApplicationChatPage from './pages/ApplicationChatPage.svelte';
  import HistoryPage from './pages/HistoryPage.svelte';
  import OverviewPage from './pages/OverviewPage.svelte';
  import ProfilePage from './pages/ProfilePage.svelte';
  import SettingsPage from './pages/SettingsPage.svelte';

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
      {#if router.current.name === 'overview'}
        <OverviewPage />
      {:else if router.current.name === 'history'}
        <HistoryPage tab={router.current.tab ?? null} />
      {:else if router.current.name === 'analytics'}
        <AnalyticsPage />
      {:else if router.current.name === 'new-application' || router.current.name === 'application'}
        <!-- One page for both: a new chat keeps its state when it adopts its new id. -->
        <ApplicationChatPage
          applicationId={router.current.name === 'application' ? router.current.id : null}
        />
      {:else if router.current.name === 'profile'}
        <ProfilePage />
      {:else if router.current.name === 'settings'}
        <SettingsPage tab={router.current.tab} />
      {/if}
    </main>
  </div>
</SidebarUi.Provider>

<ConfirmDialog />
<Toaster position="bottom-right" richColors closeButton />
