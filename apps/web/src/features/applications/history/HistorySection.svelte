<script lang="ts">
  import { onMount } from 'svelte';
  import { Search, X } from '@lucide/svelte';
  import type { ApplicationSummary, ApplicationTrackingStatus } from '@contrate-me/shared';
  import ApplicationsTable from './ApplicationsTable.svelte';
  import EmptyHistoryState from './EmptyHistoryState.svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import SetupChecklist from './SetupChecklist.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import {
    computeHistoryStats,
    defaultHistoryTab,
    filterApplications,
    type ApplicationFilterTab
  } from './application-status.js';
  import { api } from '../../../lib/api/index.js';
  import { appState } from '../../../lib/app-state.svelte.js';
  import { confirmDialog } from '../../../lib/confirm.svelte.js';
  import { historyPath, router, type HistoryTab } from '../../../lib/router.svelte.js';
  import { toast } from '../../../lib/toast.svelte.js';

  const items = $derived(appState.applications);
  let loading = $state(true);
  let loadError = $state('');
  let searchQuery = $state('');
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
  const EMPTY_TAB_MESSAGES: Record<ApplicationFilterTab, string> = {
    preparation: 'Nenhum currículo para finalizar.',
    tracking: 'Nenhuma candidatura enviada em andamento.',
    closed: 'Nenhuma candidatura encerrada ainda.',
    attention: 'Nenhuma pendência.'
  };

  const activeClass = 'border-primary bg-primary text-primary-foreground';
  const idleClass = 'border-border bg-card text-muted-foreground hover:bg-muted';
  const filterButtons = $derived([
    { id: 'preparation' as const, label: `Preparação (${stats.preparation})`, visible: true },
    { id: 'tracking' as const, label: `Em acompanhamento (${stats.tracking})`, visible: true },
    { id: 'closed' as const, label: `Encerradas (${stats.closed})`, visible: true },
    {
      id: 'attention' as const,
      label: `Pendências (${stats.attention})`,
      activeClass: 'border-warning bg-warning text-warning-foreground',
      idleClass: 'border-warning/25 bg-warning/10 text-warning hover:bg-warning/15',
      visible: stats.attention > 0
    }
  ]);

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

  async function updateTracking(id: string, status: ApplicationTrackingStatus) {
    try {
      await appState.updateApplicationTracking(id, status);
      toast.success('Acompanhamento atualizado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao atualizar acompanhamento');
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

  {#if loading}
    <div class="space-y-3" aria-busy="true" aria-label="Carregando candidaturas">
      {#each [1, 2, 3] as skeleton (skeleton)}
        <Skeleton class="h-24 rounded-2xl" />
      {/each}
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
    <!-- Search & Status Filter Bar -->
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div class="relative w-full min-w-0 sm:max-w-sm sm:flex-1">
        <Search
          class="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
          aria-hidden="true"
        />
        <Input
          type="search"
          bind:value={searchQuery}
          placeholder="Buscar por vaga ou empresa..."
          aria-label="Buscar candidaturas por cargo ou empresa"
          class="bg-card h-9 rounded-xl pr-8 pl-9 text-xs"
        />
        {#if searchQuery}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onclick={() => (searchQuery = '')}
            aria-label="Limpar busca"
            class="text-muted-foreground absolute top-1/2 right-1.5 -translate-y-1/2"
          >
            <X class="size-3.5" aria-hidden="true" />
          </Button>
        {/if}
      </div>

      <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por status">
        {#each filterButtons as filter (filter.id)}
          {#if filter.visible}
            <button
              type="button"
              onclick={() => router.navigate(historyPath(filter.id))}
              aria-pressed={statusFilter === filter.id}
              class={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                statusFilter === filter.id
                  ? (filter.activeClass ?? activeClass)
                  : (filter.idleClass ?? idleClass)
              }`}
            >
              {filter.label}
            </button>
          {/if}
        {/each}
      </div>
    </div>

    {#if filteredItems.length === 0}
      <Card.Root class="rounded-2xl border-dashed py-10">
        <Card.Content class="px-6 text-center">
          {#if searchQuery.trim()}
            <p class="text-foreground text-sm font-medium">
              Nenhuma candidatura corresponde à busca nesta aba.
            </p>
            <Button
              variant="outline"
              size="sm"
              onclick={() => (searchQuery = '')}
              class="mt-3 rounded-xl"
            >
              Limpar busca
            </Button>
          {:else}
            <p class="text-foreground text-sm font-medium">{EMPTY_TAB_MESSAGES[statusFilter]}</p>
          {/if}
        </Card.Content>
      </Card.Root>
    {:else}
      <ApplicationsTable
        variant={tableVariant}
        caption="Lista de candidaturas"
        items={filteredItems}
        onOpen={(id) => router.navigate(`/applications/${id}`)}
        onDelete={removeItem}
        onTrack={updateTracking}
      />
    {/if}
  {/if}
</section>
