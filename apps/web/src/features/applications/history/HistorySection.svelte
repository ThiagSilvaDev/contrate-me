<script module lang="ts">
  import type { ApplicationSort } from './application-status.js';

  /** The search and the order each list was left with, by its entry in the history. */
  const left: { search: string; sort: ApplicationSort | null }[] = [];
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { Plus, Search, SearchX, TriangleAlert, X } from '@lucide/svelte';
  import type { ApplicationSource, ApplicationSummary } from '@vitfolio/shared';
  import ApplicationsTable from './ApplicationsTable.svelte';
  import EmptyHistoryState from './EmptyHistoryState.svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import SetupChecklist from './SetupChecklist.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Empty from '$lib/components/ui/empty/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import * as Tabs from '$lib/components/ui/tabs/index.js';
  import {
    computeHistoryStats,
    defaultHistoryTab,
    filterApplications,
    LIST_LABEL,
    type ApplicationFilterTab
  } from './application-status.js';
  import { api } from '../../../lib/api/index.js';
  import { appState } from '../../../lib/app-state.svelte.js';
  import { confirmDialog } from '../../../lib/confirm.svelte.js';
  import { applicationPath } from '../../../lib/paths.js';
  import { historyPath, router, type HistoryTab } from '../../../lib/router.svelte.js';
  import { toast } from '../../../lib/toast.svelte.js';
  import TrackingDialog from '../tracking/TrackingDialog.svelte';
  import { TrackingController } from '../tracking/tracking.svelte.js';

  const items = $derived(appState.applications);
  const tracking = new TrackingController();
  let loading = $state(true);
  let loadError = $state('');
  // Whoever opens an application from here and comes back goes on from the same rows.
  const before = router.returned ? left[router.entry] : undefined;
  let searchQuery = $state(before?.search ?? '');
  let sort = $state(before?.sort ?? null);
  let { tab }: { tab: HistoryTab | null } = $props();

  const isSetupComplete = $derived(
    appState.profileReadiness.isReadyForApplications && appState.apiKeyConfigured === true
  );

  const stats = $derived(computeHistoryStats(items));
  // Without a tab in the URL, open the first list that has applications.
  const statusFilter = $derived<ApplicationFilterTab>(tab ?? defaultHistoryTab(stats));
  const filteredItems = $derived(filterApplications(items, statusFilter, searchQuery));
  const tableVariant = $derived(
    statusFilter === 'tracking' || statusFilter === 'closed' ? 'sent' : 'preparation'
  );
  const EMPTY_TABS: Record<ApplicationFilterTab, { title: string; description: string }> = {
    preparation: {
      title: 'Nenhum currículo em preparação',
      description: 'Cole uma vaga para adaptar seu currículo a ela.'
    },
    tracking: {
      title: 'Nenhuma candidatura enviada',
      description: 'Ao marcar uma candidatura como enviada, ela passa para esta lista.'
    },
    closed: {
      title: 'Nenhuma candidatura encerrada',
      description:
        'Ofertas aceitas, recusas, desistências e vagas sem retorno ficam guardadas aqui.'
    },
    attention: { title: 'Nenhuma pendência', description: 'Nada precisa da sua atenção agora.' }
  };

  const tabs = $derived(
    (['preparation', 'tracking', 'closed', 'attention'] as const)
      .map((id) => ({ id, label: LIST_LABEL[id], count: stats[id] }))
      .filter(({ id, count }) => id !== 'attention' || count > 0 || statusFilter === 'attention')
  );
  /** Other lists where the search has results, so an empty tab is not a dead end. */
  const matchesElsewhere = $derived(
    searchQuery.trim() && !filteredItems.length
      ? tabs
          .filter(({ id }) => id !== statusFilter && id !== 'attention')
          .map((other) => ({
            ...other,
            count: filterApplications(items, other.id, searchQuery).length
          }))
          .filter(({ count }) => count > 0)
      : []
  );

  let tabList = $state<HTMLElement | null>(null);

  // Keep the active tab visible when the list scrolls sideways on narrow screens.
  $effect(() => {
    tabList
      ?.querySelector<HTMLElement>(`[data-value="${statusFilter}"]`)
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  });

  async function load() {
    loading = true;
    loadError = '';
    try {
      await appState.loadApplications();
    } catch (err) {
      loadError = err instanceof Error ? err.message : 'Falha ao carregar candidaturas';
    } finally {
      loading = false;
    }
  }

  async function updateSource(id: string, source: ApplicationSource | null) {
    try {
      await appState.updateApplicationSource(id, source);
      toast.success(source ? 'Origem da vaga salva.' : 'Origem da vaga removida.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar a origem da vaga');
    }
  }

  async function removeItem(item: ApplicationSummary) {
    const targetLabel = item.companyName ? `${item.jobTitle} (${item.companyName})` : item.jobTitle;
    const confirmed = await confirmDialog.ask({
      title: 'Excluir candidatura',
      message: `Tem certeza que deseja excluir a candidatura "${targetLabel}"? Esta ação não pode ser desfeita.`
    });
    if (!confirmed) return;

    try {
      await api.deleteApplication(item.id);
      appState.removeApplication(item.id);
      if (statusFilter === 'attention' && stats.attention === 0) {
        void router.navigate(historyPath(), true);
      }
      toast.success('Candidatura removida.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao remover candidatura');
    }
  }

  $effect(() => {
    void router.path; // Each tab is an entry of its own.
    left[router.entry] = { search: searchQuery, sort };
  });

  onMount(load);
</script>

<section aria-label="Lista de candidaturas">
  {#if items.length > 0 && !isSetupComplete && appState.profileLoaded && appState.apiKeyConfigured !== null}
    <SetupChecklist
      profileReadiness={appState.profileReadiness}
      apiKeyConfigured={appState.apiKeyConfigured}
      onNavigate={(path) => router.navigate(path)}
    />
  {/if}

  {#if loading && !items.length}
    <div aria-busy="true">
      <p role="status" class="sr-only">Carregando candidaturas…</p>
      <div aria-hidden="true">
        <div class="mb-4 flex flex-wrap justify-between gap-3">
          <Skeleton class="h-9 w-full rounded-lg sm:max-w-sm" />
          <Skeleton class="h-9 w-full rounded-lg sm:w-96" />
        </div>
        <div class="panel divide-border divide-y">
          {#each [1, 2, 3, 4] as row (row)}
            <div class="flex items-center gap-6 px-5 py-3.5">
              <div class="flex-1 space-y-2">
                <Skeleton class="h-4 w-2/3 max-w-60" />
                <Skeleton class="h-3 w-1/3 max-w-32" />
              </div>
              <Skeleton class="hidden h-4 w-28 md:block" />
              <Skeleton class="hidden h-4 w-24 md:block" />
              <Skeleton class="h-7 w-24" />
            </div>
          {/each}
        </div>
      </div>
    </div>
  {:else if loadError}
    <ErrorAlert
      title="Não foi possível carregar as candidaturas."
      message={loadError}
      onRetry={load}
    />
  {:else if items.length === 0}
    <EmptyHistoryState
      checkingSetup={appState.checkingSetup}
      profileLoaded={appState.profileLoaded}
      profileReady={appState.profileReadiness.isReadyForApplications}
      apiKeyConfigured={appState.apiKeyConfigured}
      onRetrySetup={() => void appState.refresh()}
      onNavigate={(path) => void router.navigate(path)}
    />
  {:else}
    <Tabs.Root
      value={statusFilter}
      activationMode="manual"
      onValueChange={(value) => void router.navigate(historyPath(value as HistoryTab))}
      class="gap-4"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="relative w-full min-w-0 sm:max-w-sm sm:flex-1">
          <Search
            class="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <!-- Escape and the button clear it; the browser's own "x" would be a second one. -->
          <Input
            type="search"
            bind:value={searchQuery}
            placeholder="Buscar por vaga ou empresa"
            aria-label="Buscar candidaturas por vaga ou empresa"
            class="bg-card h-9 pr-10 pl-9 [&::-webkit-search-cancel-button]:hidden"
          />
          {#if searchQuery}
            <Button
              variant="ghost"
              size="icon-sm"
              onclick={() => (searchQuery = '')}
              aria-label="Limpar busca"
              class="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2 active:-translate-y-1/2!"
            >
              <X class="size-3.5" aria-hidden="true" />
            </Button>
          {/if}
        </div>

        <Tabs.List
          bind:ref={tabList}
          aria-label="Listas de candidaturas"
          class="max-w-full [scrollbar-width:none] justify-start overflow-x-auto group-data-horizontal/tabs:h-9 max-sm:w-full [&::-webkit-scrollbar]:hidden"
        >
          {#each tabs as item (item.id)}
            <Tabs.Trigger
              value={item.id}
              class={[
                'px-2.5 max-sm:px-2 max-sm:text-[0.8125rem]',
                item.id === 'attention'
                  ? 'text-warning data-active:text-warning'
                  : 'text-muted-foreground'
              ]}
            >
              {#if item.id === 'attention'}
                <TriangleAlert class="size-3.5" aria-hidden="true" />
              {/if}
              {item.label}
              <span class="text-xs font-semibold tabular-nums">{item.count}</span>
            </Tabs.Trigger>
          {/each}
        </Tabs.List>
      </div>

      <p class="sr-only" role="status">
        {#if searchQuery.trim()}
          {filteredItems.length === 1
            ? '1 candidatura encontrada'
            : `${filteredItems.length} candidaturas encontradas`}
        {/if}
      </p>

      <Tabs.Content value={statusFilter}>
        {#if filteredItems.length === 0}
          <Empty.Root class="border-border bg-card border border-dashed py-12">
            <Empty.Header>
              {#if searchQuery.trim()}
                <Empty.Media variant="icon"><SearchX aria-hidden="true" /></Empty.Media>
                <Empty.Title>Nada encontrado nesta lista</Empty.Title>
                <Empty.Description>
                  {matchesElsewhere.length
                    ? `“${searchQuery.trim()}” aparece em outra lista.`
                    : `Nenhuma candidatura corresponde a “${searchQuery.trim()}”.`}
                </Empty.Description>
              {:else}
                <Empty.Title>{EMPTY_TABS[statusFilter].title}</Empty.Title>
                <Empty.Description>{EMPTY_TABS[statusFilter].description}</Empty.Description>
              {/if}
            </Empty.Header>
            <Empty.Content class="flex-row flex-wrap justify-center">
              {#if searchQuery.trim()}
                {#each matchesElsewhere as other (other.id)}
                  <Button
                    variant="outline"
                    size="sm"
                    onclick={() => router.navigate(historyPath(other.id))}
                  >
                    Ver em {other.label} ({other.count})
                  </Button>
                {/each}
                <Button variant="ghost" size="sm" onclick={() => (searchQuery = '')}>
                  Limpar busca
                </Button>
              {:else if statusFilter === 'preparation'}
                <Button size="sm" onclick={() => router.navigate('/applications/new')}>
                  <Plus aria-hidden="true" />
                  Nova candidatura
                </Button>
              {/if}
            </Empty.Content>
          </Empty.Root>
        {:else}
          <ApplicationsTable
            variant={tableVariant}
            caption="Lista de candidaturas"
            items={filteredItems}
            bind:chosenSort={sort}
            onOpen={(id) => router.navigate(applicationPath(id))}
            {tracking}
            onDelete={removeItem}
            onSource={updateSource}
          />
        {/if}
      </Tabs.Content>
    </Tabs.Root>
  {/if}
</section>

<TrackingDialog {tracking} />
