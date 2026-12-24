<script lang="ts">
  import { onMount } from 'svelte';
  import { ChartColumn, Plus } from '@lucide/svelte';
  import {
    repliesByMatchTier,
    resultsBySource,
    searchResults,
    type ApplicationAnalytics
  } from '@vitfolio/shared';
  import MatchReplies from '../features/analytics/MatchReplies.svelte';
  import { PERIOD_OPTIONS } from '../features/analytics/metrics-presentation.js';
  import RequirementGaps from '../features/analytics/RequirementGaps.svelte';
  import SearchResults from '../features/analytics/SearchResults.svelte';
  import SeniorityMatch from '../features/analytics/SeniorityMatch.svelte';
  import SourceBreakdown from '../features/analytics/SourceBreakdown.svelte';
  import WeeklyActivity from '../features/analytics/WeeklyActivity.svelte';
  import { api } from '../lib/api/index.js';
  import PageHeader from '../layout/PageHeader.svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Empty from '$lib/components/ui/empty/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import * as ToggleGroup from '$lib/components/ui/toggle-group/index.js';
  import { router } from '../lib/router.svelte.js';

  let data = $state<ApplicationAnalytics | null>(null);
  let loading = $state(true);
  let loadError = $state('');
  /** Three months: long enough for most hiring processes to answer. */
  let periodValue = $state('90');

  const applications = $derived(data?.applications ?? []);
  const period = $derived(
    PERIOD_OPTIONS.find(({ value }) => value === periodValue)?.period ?? null
  );
  const results = $derived(searchResults(applications, period, new Date()));
  const sources = $derived(resultsBySource(applications, period, new Date()));
  const everSent = $derived(applications.some(({ tracking }) => tracking.submittedAt));

  async function load() {
    loading = true;
    loadError = '';
    try {
      data = await api.getApplicationAnalytics();
    } catch (err) {
      loadError = err instanceof Error ? err.message : 'Falha ao carregar métricas';
    } finally {
      loading = false;
    }
  }

  onMount(load);
</script>

<div class="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
  <div class="@container space-y-8">
    <PageHeader
      title="Desempenho"
      description="Veja como sua busca está indo e o que vale ajustar no seu perfil."
    />

    {#if loading}
      <div aria-busy="true">
        <p role="status" class="sr-only">Carregando desempenho…</p>
        <div class="space-y-4" aria-hidden="true">
          <Skeleton class="h-7 w-64 rounded-lg" />
          <Skeleton class="h-40 rounded-xl" />
          <div class="grid gap-4 @3xl:grid-cols-2">
            <Skeleton class="h-72 rounded-xl" />
            <Skeleton class="h-72 rounded-xl" />
          </div>
        </div>
      </div>
    {:else if loadError}
      <ErrorAlert
        title="Não foi possível carregar os dados de desempenho."
        message={loadError}
        onRetry={load}
      />
    {:else if !data || applications.length === 0}
      <Empty.Root class="border-border bg-card border border-dashed py-14">
        <Empty.Header>
          <Empty.Media variant="icon"><ChartColumn aria-hidden="true" /></Empty.Media>
          <Empty.Title><h2>Ainda não há dados para análise</h2></Empty.Title>
          <Empty.Description>
            Crie sua primeira candidatura para acompanhar respostas, entrevistas e requisitos.
          </Empty.Description>
        </Empty.Header>
        <Empty.Content>
          <Button onclick={() => router.navigate('/applications/new')} size="lg" class="px-4">
            <Plus aria-hidden="true" />
            Criar primeira candidatura
          </Button>
        </Empty.Content>
      </Empty.Root>
    {:else}
      <section class="space-y-4" aria-labelledby="search-results">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="search-results" class="font-display text-foreground text-lg font-bold">
              Sua busca está funcionando?
            </h2>
            <p class="text-muted-foreground mt-0.5 text-sm">
              Conta as candidaturas pela data de envio registrada.
            </p>
          </div>
          <ToggleGroup.Root
            type="single"
            size="sm"
            variant="outline"
            spacing={0}
            class="bg-card"
            aria-label="Período"
            bind:value={
              () => periodValue,
              (next) => {
                // Pressing the active option again keeps it: there is always a period.
                if (next) periodValue = next;
              }
            }
          >
            {#each PERIOD_OPTIONS as { value, label } (value)}
              <ToggleGroup.Item {value} class="px-3">{label}</ToggleGroup.Item>
            {/each}
          </ToggleGroup.Root>
        </div>
        <SearchResults {results} {period} {everSent} />
        <div class="grid items-start gap-4 @3xl:grid-cols-2">
          <SourceBreakdown rows={sources} />
          <WeeklyActivity items={applications} />
        </div>
      </section>

      <section class="space-y-4" aria-labelledby="improve">
        <div>
          <h2 id="improve" class="font-display text-foreground text-lg font-bold">
            O que pode melhorar
          </h2>
          <p class="text-muted-foreground mt-0.5 text-sm">
            Considera todas as suas candidaturas, de qualquer período.
          </p>
        </div>
        <div class="grid items-start gap-4 @3xl:grid-cols-2">
          <RequirementGaps gaps={data.requirements} assessed={data.assessedApplications} />
          <div class="space-y-4">
            <MatchReplies tiers={repliesByMatchTier(applications)} />
            <SeniorityMatch seniorities={data.seniorities} />
          </div>
        </div>
      </section>
    {/if}
  </div>
</div>
