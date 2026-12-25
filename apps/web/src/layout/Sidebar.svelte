<script lang="ts">
  import { tick } from 'svelte';
  import {
    Briefcase,
    ChartColumn,
    LayoutDashboard,
    Moon,
    Plus,
    ShieldCheck,
    Sun,
    UserRound
  } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Sidebar from '$lib/components/ui/sidebar/index.js';
  import {
    computeHistoryStats,
    defaultHistoryTab,
    needsAttention
  } from '../features/applications/history/application-status.js';
  import { appState } from '../lib/app-state.svelte.js';
  import { PROFILE_SECTIONS } from '../features/profile/state/sections.js';
  import { profilePath, sectionFromSlug } from '../features/profile/state/section-slugs.js';
  import { historyPath, router, type HistoryTab } from '../lib/router.svelte.js';
  import { session } from '../lib/session.svelte.js';
  import { themeStore } from '../lib/theme.svelte.js';
  import SidebarProfileFooter from './sidebar/SidebarProfileFooter.svelte';
  import SidebarSubMenu, { type SidebarSubItem } from './sidebar/SidebarSubMenu.svelte';

  let { onNavigate }: { onNavigate?: (path: string) => Promise<boolean> } = $props();

  const sidebar = Sidebar.useSidebar();

  const pendingCount = $derived(appState.applications.filter(needsAttention).length);
  const listStats = $derived(computeHistoryStats(appState.applications));
  /** The list being viewed, so its shortcut is highlighted even when the URL has no tab. */
  const activeList = $derived(
    router.current.name === 'history' ? (router.current.tab ?? defaultHistoryTab(listStats)) : null
  );
  const applicationLists = $derived([
    { tab: 'preparation' as const, label: 'Preparação', count: listStats.preparation },
    { tab: 'tracking' as const, label: 'Em acompanhamento', count: listStats.tracking },
    { tab: 'closed' as const, label: 'Encerradas', count: listStats.closed }
  ] satisfies { tab: HistoryTab; label: string; count: number }[]);

  const navItems = $derived([
    {
      id: 'overview' as const,
      label: 'Início',
      path: '/',
      icon: LayoutDashboard,
      active: router.current.name === 'overview'
    },
    {
      id: 'history' as const,
      label: 'Candidaturas',
      path: '/applications',
      icon: Briefcase,
      active:
        router.current.name === 'history' ||
        router.current.name === 'new-application' ||
        router.current.name === 'application'
    },
    {
      id: 'analytics' as const,
      label: 'Desempenho',
      path: '/analytics',
      icon: ChartColumn,
      active: router.current.name === 'analytics'
    },
    {
      id: 'profile' as const,
      label: 'Perfil mestre',
      path: '/profile',
      icon: UserRound,
      active: ['profile', 'profile-import'].includes(router.current.name)
    },
    ...(session.isAdmin
      ? [
          {
            id: 'admin' as const,
            label: 'Administração',
            path: '/admin',
            icon: ShieldCheck,
            active: router.current.name === 'admin'
          }
        ]
      : [])
  ]);

  const isAccountItem = ({ id }: { id: string }) => id === 'profile' || id === 'admin';
  const mainItems = $derived(navItems.filter((item) => !isAccountItem(item)));
  const accountItems = $derived(navItems.filter(isAccountItem));
  const hasApplications = $derived(appState.applications.length > 0);

  const historySubItems = $derived<SidebarSubItem[]>(
    applicationLists.map((list) => ({
      key: list.tab,
      label: list.label,
      count: hasApplications ? list.count : null,
      active: activeList === list.tab,
      path: historyPath(list.tab)
    }))
  );
  /** The profile section being viewed, so its shortcut is highlighted even without `?secao=`. */
  const activeProfileSection = $derived(
    router.current.name === 'profile' ? sectionFromSlug(router.current.section ?? null) : null
  );
  /** Kept by the shortcuts: the person is still looking for where it goes. */
  const requirement = $derived(
    router.current.name === 'profile' ? router.current.requirement : undefined
  );
  const profileSubItems = $derived<SidebarSubItem[]>(
    PROFILE_SECTIONS.map((section) => ({
      key: section.id,
      label: section.label,
      count: appState.profile && section.getCount ? section.getCount(appState.profile) : null,
      active: activeProfileSection === section.id,
      path: profilePath(section.id, requirement)
    }))
  );
  const profileIncomplete = $derived(
    appState.profileLoaded && appState.profileReadiness.percent < 100
  );

  async function goTo(path: string) {
    const navigated = await (onNavigate ? onNavigate(path) : router.navigate(path));
    if (!navigated || !sidebar.openMobile) return;
    sidebar.setOpenMobile(false);
    // The closing menu gives the focus back to its button: take it to the page that opened.
    await tick();
    if (!document.activeElement?.closest('[role="dialog"]')) {
      document.querySelector('main')?.focus({ preventScroll: true });
    }
  }

  function toggleTheme() {
    themeStore.setPreference(themeStore.isDark ? 'light' : 'dark');
  }
</script>

{#snippet menuItem(item: (typeof navItems)[number])}
  {@const Icon = item.icon}
  {@const subItems =
    item.id === 'history' ? historySubItems : item.id === 'profile' ? profileSubItems : null}
  {@const subLabel = item.id === 'history' ? 'Listas de candidaturas' : 'Seções do Perfil mestre'}
  {@const trailingIndicator =
    item.id === 'history' && pendingCount > 0
      ? {
          text: String(pendingCount),
          srText: pendingCount === 1 ? 'pendência' : 'pendências'
        }
      : item.id === 'profile' && profileIncomplete
        ? {
            text: `${appState.profileReadiness.percent}%`,
            srText: 'concluído'
          }
        : null}
  <Sidebar.MenuItem>
    <Sidebar.MenuButton
      isActive={item.active}
      aria-current={item.active ? 'page' : undefined}
      title={item.id === 'profile' && profileIncomplete
        ? `Faltando: ${appState.profileReadiness.missingLabels.join(', ')}`
        : undefined}
      class="text-sidebar-foreground/80 hover:bg-sidebar-accent/75 hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground data-active:before:bg-sidebar-primary data-active:[&_svg]:text-sidebar-primary relative h-9 gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-[background-color,color] duration-150 ease-out before:absolute before:inset-y-1.5 before:left-0.5 before:w-1 before:rounded-full before:bg-transparent before:transition-colors before:duration-150 [&_svg]:size-[1.0625rem] [&_svg]:opacity-75 data-active:[&_svg]:opacity-100"
      onclick={() => goTo(item.path)}
    >
      <Icon aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate">{item.label}</span>
      {#if trailingIndicator}
        <span class="shrink-0 text-[0.8125rem] font-semibold text-amber-300 tabular-nums">
          {trailingIndicator.text}<span class="sr-only"> {trailingIndicator.srText}</span>
        </span>
      {/if}
    </Sidebar.MenuButton>

    {#if subItems}
      <SidebarSubMenu label={subLabel} items={subItems} onSelect={(path) => void goTo(path)} />
    {/if}
  </Sidebar.MenuItem>
{/snippet}

<Sidebar.Root>
  <Sidebar.Header class="flex-row items-center justify-between gap-1.5 px-3 pt-4 pb-3">
    <button
      type="button"
      onclick={() => goTo('/')}
      class="hover:bg-sidebar-accent/70 -ml-1 flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition-colors duration-150 ease-out"
    >
      <img
        src="/vitfolio-logo.png"
        alt=""
        class="ring-sidebar-primary/30 size-8 shrink-0 rounded-lg ring-1"
      />
      <span class="flex min-w-0 flex-col">
        <span
          class="font-display text-sidebar-accent-foreground text-[1.0625rem] leading-tight font-bold tracking-[-0.03em]"
        >
          Vitfolio
        </span>
        <span
          class="text-sidebar-foreground/65 truncate text-[0.8125rem] leading-snug tracking-[-0.01em]"
        >
          Currículos sob medida
        </span>
        <span class="sr-only">Ir para o Início</span>
      </span>
    </button>

    <button
      type="button"
      onclick={toggleTheme}
      aria-label={themeStore.isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
      title={themeStore.isDark ? 'Tema claro' : 'Tema escuro'}
      class="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 ease-out"
    >
      {#if themeStore.isDark}
        <Sun class="size-4" aria-hidden="true" />
      {:else}
        <Moon class="size-4" aria-hidden="true" />
      {/if}
    </button>
  </Sidebar.Header>

  <div class="px-3 pb-3">
    <Button
      class="bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90 h-9.5 w-full justify-start gap-2 rounded-lg px-3 text-sm font-semibold shadow-sm transition-[background-color,box-shadow,transform] duration-150 ease-out active:scale-[0.99]"
      onclick={() => goTo('/applications/new')}
    >
      <Plus class="size-4 shrink-0" aria-hidden="true" />
      Nova candidatura
    </Button>
  </div>

  <Sidebar.Content
    class="[scrollbar-width:thin] [scrollbar-color:var(--sidebar-border)_transparent] gap-0 overflow-x-hidden overflow-y-auto px-3"
  >
    <nav aria-label="Navegação principal" class="contents">
      <Sidebar.Group class="p-0 py-1.5">
        <Sidebar.GroupLabel
          class="text-sidebar-foreground/55 h-6.5 px-2.5 text-[0.8125rem] font-medium tracking-normal"
        >
          Trabalho
        </Sidebar.GroupLabel>
        <Sidebar.GroupContent>
          <Sidebar.Menu class="gap-0.5">
            {#each mainItems as item (item.id)}
              {@render menuItem(item)}
            {/each}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>

      <Sidebar.Separator class="bg-sidebar-border/80 mx-2 my-1.5 w-auto" />

      <Sidebar.Group class="p-0 py-1.5">
        <Sidebar.GroupLabel
          class="text-sidebar-foreground/55 h-6.5 px-2.5 text-[0.8125rem] font-medium tracking-normal"
        >
          Conta
        </Sidebar.GroupLabel>
        <Sidebar.GroupContent>
          <Sidebar.Menu class="gap-0.5">
            {#each accountItems as item (item.id)}
              {@render menuItem(item)}
            {/each}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
    </nav>
  </Sidebar.Content>

  <SidebarProfileFooter onNavigate={(path) => void goTo(path)} />
</Sidebar.Root>
