<script lang="ts">
  import {
    Briefcase,
    ChartColumn,
    ChevronRight,
    LayoutDashboard,
    Moon,
    Plus,
    Settings,
    Sun,
    UserRound
  } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import * as Sidebar from '$lib/components/ui/sidebar/index.js';
  import {
    computeHistoryStats,
    defaultHistoryTab,
    needsAttention
  } from '../../features/applications/history/application-status.js';
  import { appState } from '../../lib/app-state.svelte.js';
  import { PROFILE_SECTIONS } from '../../features/profile/state/sections.js';
  import { profilePath, sectionFromSlug } from '../../features/profile/state/section-slugs.js';
  import { historyPath, router, type HistoryTab } from '../../lib/router.svelte.js';
  import { themeStore } from '../../lib/theme.svelte.js';

  let { onNavigate }: { onNavigate?: (path: string) => Promise<boolean> } = $props();

  const sidebar = Sidebar.useSidebar();

  const profileName = $derived(appState.profile?.profile.fullName.trim() || 'Perfil local');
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
  const profileInitials = $derived.by(() => {
    const raw = appState.profile?.profile.fullName.trim();
    if (!raw) return 'PL';
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  });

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
      label: 'Meu currículo base',
      path: '/profile',
      icon: UserRound,
      active: router.current.name === 'profile'
    },
    {
      id: 'settings' as const,
      label: 'Configurações',
      path: '/settings',
      icon: Settings,
      active: router.current.name === 'settings'
    }
  ]);

  const mainItems = $derived(navItems.filter(({ id }) => id !== 'profile' && id !== 'settings'));
  const accountItems = $derived(navItems.filter(({ id }) => id === 'profile' || id === 'settings'));
  const hasApplications = $derived(appState.applications.length > 0);

  type SubItem = {
    key: string;
    label: string;
    count: number | null;
    active: boolean;
    path: string;
  };
  const historySubItems = $derived<SubItem[]>(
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
  const profileSubItems = $derived<SubItem[]>(
    PROFILE_SECTIONS.map((section) => ({
      key: section.id,
      label: section.label,
      count: appState.profile && section.getCount ? section.getCount(appState.profile) : null,
      active: activeProfileSection === section.id,
      path: profilePath(section.id)
    }))
  );
  const profileIncomplete = $derived(
    appState.profileLoaded && appState.profileReadiness.percent < 100
  );

  const profileSubtitle = $derived(
    appState.profile?.profile.headline.trim() || appState.profile?.profile.email.trim() || ''
  );

  async function goTo(path: string) {
    const navigated = await (onNavigate ? onNavigate(path) : router.navigate(path));
    if (navigated) sidebar.setOpenMobile(false);
  }

  function toggleTheme() {
    themeStore.setPreference(themeStore.isDark ? 'light' : 'dark');
  }
</script>

{#snippet subMenu(label: string, items: SubItem[])}
  <Sidebar.MenuSub
    aria-label={label}
    class="border-sidebar-border/90 mt-0.5 mr-0 ml-[1.125rem] gap-0.5 border-l py-0.5 pr-0 pl-2.5"
  >
    {#each items as sub (sub.key)}
      <Sidebar.MenuSubItem>
        <Sidebar.MenuSubButton
          isActive={sub.active}
          class="text-sidebar-foreground/70 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground h-7.5 w-full rounded-md px-2.5 text-[0.8125rem] transition-[background-color,color] duration-150 ease-out data-active:font-medium"
        >
          {#snippet child({ props })}
            <button
              {...props}
              type="button"
              aria-current={sub.active ? 'page' : undefined}
              onclick={() => goTo(sub.path)}
            >
              <span class="min-w-0 flex-1 truncate text-left">{sub.label}</span>
              {#if sub.count !== null}
                <span
                  class="ms-auto shrink-0 text-[0.8125rem] font-medium tabular-nums {sub.active
                    ? 'text-sidebar-primary'
                    : sub.count === 0
                      ? 'text-sidebar-foreground/35'
                      : 'text-sidebar-foreground/70'}"
                >
                  {sub.count}
                </span>
              {/if}
            </button>
          {/snippet}
        </Sidebar.MenuSubButton>
      </Sidebar.MenuSubItem>
    {/each}
  </Sidebar.MenuSub>
{/snippet}

{#snippet menuItem(item: (typeof navItems)[number])}
  {@const Icon = item.icon}
  {@const subItems =
    item.id === 'history' ? historySubItems : item.id === 'profile' ? profileSubItems : null}
  {@const subLabel = item.id === 'history' ? 'Listas de candidaturas' : 'Seções do currículo base'}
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
      {@render subMenu(subLabel, subItems)}
    {/if}
  </Sidebar.MenuItem>
{/snippet}

<Sidebar.Root>
  <Sidebar.Header class="flex-row items-center justify-between gap-1.5 px-3 pt-4 pb-3">
    <button
      type="button"
      onclick={() => goTo('/')}
      aria-label="Contrate-me, ir para o Início"
      class="hover:bg-sidebar-accent/70 -ml-1 flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition-colors duration-150 ease-out"
    >
      <img
        src="/contrate-me-logo.png"
        alt=""
        class="ring-sidebar-primary/30 size-8 shrink-0 rounded-lg ring-1"
      />
      <span class="flex min-w-0 flex-col">
        <span
          class="font-display text-sidebar-accent-foreground text-[1.0625rem] leading-tight font-bold tracking-[-0.03em]"
        >
          Contrate-me
        </span>
        <span
          class="text-sidebar-foreground/65 truncate text-[0.8125rem] leading-snug tracking-[-0.01em]"
        >
          Currículos sob medida
        </span>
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

  <Sidebar.Footer class="border-sidebar-border/90 border-t p-2.5">
    <button
      type="button"
      onclick={() => goTo('/profile')}
      class="hover:bg-sidebar-accent/80 group/profile flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors duration-150 ease-out"
    >
      <span
        class="bg-sidebar-primary/18 text-sidebar-primary ring-sidebar-primary/35 flex size-8 shrink-0 items-center justify-center rounded-full text-[0.8125rem] font-semibold ring-1"
        aria-hidden="true"
      >
        {profileInitials}
      </span>
      <span class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="text-sidebar-accent-foreground truncate text-sm leading-tight font-semibold">
          {profileName}
        </span>
        {#if profileIncomplete}
          <span
            class="text-sidebar-foreground/70 flex items-center gap-2 text-[0.8125rem] leading-tight"
          >
            <Progress
              value={appState.profileReadiness.percent}
              class="bg-sidebar-foreground/15 h-1.5 flex-1 [&>[data-slot=progress-indicator]]:bg-amber-400"
              aria-label="Currículo base completo"
            />
            <span class="font-medium text-amber-300 tabular-nums"
              >{appState.profileReadiness.percent}%</span
            >
          </span>
        {:else if profileSubtitle}
          <span class="text-sidebar-foreground/65 truncate text-[0.8125rem] leading-snug">
            {profileSubtitle}
          </span>
        {/if}
      </span>
      <ChevronRight
        class="text-sidebar-foreground/55 group-hover/profile:text-sidebar-accent-foreground size-4 shrink-0 transition-[transform,color] duration-150 ease-out group-hover/profile:translate-x-0.5"
        aria-hidden="true"
      />
    </button>
  </Sidebar.Footer>
</Sidebar.Root>
