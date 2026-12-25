<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import MobileHeader from './layout/MobileHeader.svelte';
  import Sidebar from './layout/Sidebar.svelte';
  import ConfirmDialog from '$lib/components/composed/ConfirmDialog.svelte';
  import Modal from '$lib/components/composed/Modal.svelte';
  import * as SidebarUi from '$lib/components/ui/sidebar/index.js';
  import { Toaster } from '$lib/components/ui/sonner/index.js';
  import { appState } from './lib/app-state.svelte.js';
  import { session } from './lib/session.svelte.js';
  import { router, welcomePath, type RouteMatch } from './lib/router.svelte.js';
  import { IsMobile } from './lib/hooks/is-mobile.svelte.js';
  import { LazyComponent } from './lib/lazy-component.svelte.js';
  import { pageTitle } from './lib/page-title.js';
  import PageLoading from './layout/PageLoading.svelte';
  import { needsWelcome } from './features/welcome/needs-welcome.js';

  // Each page is its own chunk, fetched the first time its route opens.
  const pages = {
    welcome: new LazyComponent(() => import('./pages/WelcomePage.svelte')),
    overview: new LazyComponent(() => import('./pages/OverviewPage.svelte')),
    history: new LazyComponent(() => import('./pages/HistoryPage.svelte')),
    analytics: new LazyComponent(() => import('./pages/AnalyticsPage.svelte')),
    chat: new LazyComponent(() => import('./pages/ApplicationChatPage.svelte')),
    profile: new LazyComponent(() => import('./pages/ProfilePage.svelte')),
    profileImport: new LazyComponent(() => import('./pages/ProfileImportPage.svelte')),
    admin: new LazyComponent(() => import('./pages/AdminPage.svelte')),
    settings: new LazyComponent(() => import('./pages/SettingsPage.svelte'))
  };

  type BackgroundRoute = Exclude<RouteMatch, { name: 'settings' }>;

  /** Where a message at the bottom would cover the actions of the page. */
  const phone = new IsMobile(640);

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

  /** How far down each page was left, by its entry in the history. */
  const scrolls: number[] = [];
  let entry = router.entry;

  $effect.pre(() => {
    const route = router.current;
    const currentPath = router.path;
    if (route.name !== 'settings') {
      const pathChanged = currentPath !== backgroundPath;
      backgroundRoute = route;
      backgroundPath = currentPath;
      if (pathChanged) {
        scrolls[entry] = main?.scrollTop ?? 0;
        const top = router.entry < entry ? scrolls[router.entry] : 0;
        main?.scrollTo({ top: 0, behavior: 'instant' });
        // Going back finds the page where it was left, once it is on screen again.
        if (top) void tick().then(() => main?.scrollTo({ top, behavior: 'instant' }));
      }
      entry = router.entry;
    }
  });

  /** The admin page is only for admins; the API refuses its requests from anyone else. */
  const shownRoute = $derived<BackgroundRoute>(
    backgroundRoute.name === 'admin' && !session.isAdmin ? { name: 'overview' } : backgroundRoute
  );

  /** Whether Início may open: the welcome was ruled out or opened in this visit. */
  let homeReady = $state(false);
  const checkingWelcome = $derived(shownRoute.name === 'overview' && !homeReady);

  // Someone new gets the welcome in place of the first Início of the visit. Other addresses open
  // where they point, and from then on Início always opens, even if nothing could be saved.
  $effect(() => {
    void isSettingsOpen; // Asks again when the settings close.
    if (shownRoute.name === 'welcome') homeReady = true;
    else if (checkingWelcome) untrack(() => void openHome());
  });

  async function openHome() {
    const welcome = await needsWelcome();
    if (!checkingWelcome) return;
    if (welcome) {
      // Opened first by its address: the welcome comes when the person closes them.
      if (isSettingsOpen) return;
      await router.navigate(welcomePath(), true);
    }
    homeReady = true;
  }

  const backgroundPage = $derived.by(() => {
    switch (shownRoute.name) {
      case 'welcome':
        return pages.welcome;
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
      case 'profile-import':
        return pages.profileImport;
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

  // The chat sets its own title, and keeps it while the settings are open over it.
  $effect(() => {
    const title = pageTitle(shownRoute) && pageTitle(isSettingsOpen ? router.current : shownRoute);
    if (title) document.title = title;
  });

  /** The page the keyboard was last taken to. */
  let focusedPage = untrack(() => backgroundPage);

  // Opening another page puts the keyboard and the screen reader at its start, unless the
  // page has already placed the focus itself. The first page keeps the browser's own start.
  $effect(() => {
    if (backgroundPage === focusedPage) return;
    focusedPage = backgroundPage;
    // The page being left may still be on screen here, with the control that was just used.
    void tick().then(() => {
      if (!main?.contains(document.activeElement)) main?.focus({ preventScroll: true });
    });
  });

  const showSidebar = $derived(
    !checkingWelcome && !['welcome', 'new-application', 'application'].includes(shownRoute.name)
  );

  onMount(() => {
    void appState.refresh();
    void appState.loadApplications().catch(() => {});
  });
</script>

<SidebarUi.Provider class="bg-background text-foreground h-full min-h-0 overflow-hidden">
  {#if showSidebar}
    <a
      href="#conteudo"
      class="bg-primary text-primary-foreground sr-only z-50 rounded-lg text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:px-4 focus:py-2"
      onclick={(event) => {
        event.preventDefault();
        main?.focus();
      }}
    >
      Pular para o conteúdo
    </a>
    <Sidebar onNavigate={navigate} />
  {/if}

  <div class="flex min-h-0 min-w-0 flex-1 flex-col">
    {#if showSidebar}
      <MobileHeader onNavigate={navigate} />
    {/if}

    <main
      bind:this={main}
      id="conteudo"
      tabindex="-1"
      class="relative min-h-0 min-w-0 flex-1 overflow-y-auto outline-none focus-visible:outline-none"
    >
      {#if checkingWelcome}
        <PageLoading failed={false} />
      {:else if backgroundPage && !backgroundPage.component}
        <PageLoading failed={backgroundPage.failed} />
      {:else if shownRoute.name === 'welcome' && pages.welcome.component}
        <pages.welcome.component step={shownRoute.step} />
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
      {:else if shownRoute.name === 'profile-import' && pages.profileImport.component}
        <pages.profileImport.component />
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
      <PageLoading failed={true} />
    </Modal>
  {/if}
{/if}

<ConfirmDialog />
<Toaster
  position={phone.current ? 'top-center' : 'bottom-right'}
  mobileOffset={{ top: '5.5rem' }}
  richColors
  closeButton
/>
