<script lang="ts">
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { onMount } from 'svelte';
  import {
    ArrowUpRight,
    ChartColumn,
    MessageSquareReply,
    ChartNoAxesCombined,
    CircleCheck,
    FilePlusCorner
  } from '@lucide/svelte';
  import { applicationStage, type ApplicationAnalytics } from '@contrate-me/shared';
  import ApplicationFunnel from '../features/analytics/ApplicationFunnel.svelte';
  import { responseOutcomes, trackedOutcomes } from '../features/analytics/application-activity.js';
  import ApplicationInsights from '../features/analytics/ApplicationInsights.svelte';
  import { computeAnalyticsMetrics } from '../features/analytics/analytics-metrics.js';
  import { getMatchBadgeClass } from '../features/applications/history/application-status.js';
  import {
    getMatchPresentation,
    STAGE_PRESENTATION
  } from '../features/applications/presentation.js';
  import { api } from '../lib/api/index.js';
  import PageHeader from '../components/layout/PageHeader.svelte';
  import ErrorAlert from '../components/ui/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { router } from '../lib/router.svelte.js';

  let data = $state<ApplicationAnalytics | null>(null);
  let loading = $state(true);
  let loadError = $state('');

  const metrics = $derived(computeAnalyticsMetrics(data?.applications ?? []));

  const outcomes = $derived(trackedOutcomes(data?.applications ?? []));
  const responses = $derived(responseOutcomes(data?.applications ?? []));

  type Kpi = {
    label: string;
    value: string;
    hint: string;
    detail?: string;
    icon: typeof ChartColumn;
    color: string;
    iconBg: string;
  };

  const kpis: Kpi[] = $derived([
    {
      label: 'Taxa de resposta',
      value: responses.responseRate !== null ? `${responses.responseRate}%` : '—',
      hint: responses.submitted
        ? `${responses.responses} de ${responses.submitted} enviadas`
        : 'Registre o primeiro envio em Candidaturas',
      detail: responses.awaiting ? `${responses.awaiting} aguardando resposta` : undefined,
      icon: MessageSquareReply,
      color: 'text-info',
      iconBg: 'bg-info/12 text-info ring-1 ring-info/25'
    },
    {
      label: 'Taxa de entrevista',
      value: outcomes.interviewRate !== null ? `${outcomes.interviewRate}%` : '—',
      hint: outcomes.submitted
        ? `${outcomes.interviews} de ${outcomes.submitted} enviadas`
        : 'Registre o primeiro envio em Candidaturas',
      icon: CircleCheck,
      color: 'text-success',
      iconBg: 'bg-success/12 text-success ring-1 ring-success/25'
    },
    {
      label: 'Aderência média',
      value: metrics.summary.avgMatch !== null ? `${metrics.summary.avgMatch}%` : '—',
      hint: 'Média entre vagas avaliadas',
      detail: metrics.matchBuckets
        .filter(({ count }) => count > 0)
        .map(({ label, count }) => `${count} ${label.toLocaleLowerCase('pt-BR')}`)
        .join(' · '),
      icon: ChartNoAxesCombined,
      color:
        metrics.summary.avgMatch === null
          ? 'text-muted-foreground'
          : getMatchPresentation(metrics.summary.avgMatch).tone.text,
      iconBg:
        metrics.summary.avgMatch === null
          ? 'bg-muted text-muted-foreground ring-1 ring-border'
          : getMatchPresentation(metrics.summary.avgMatch).tone.iconBg
    }
  ]);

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
  <div class="space-y-8">
    <PageHeader
      title="Desempenho"
      description="Compare a aderência das vagas, os requisitos e os resultados das suas candidaturas."
    >
      {#snippet actions()}
        <Button onclick={() => router.navigate('/applications/new')} class="rounded-xl px-4 py-2.5">
          <FilePlusCorner class="size-4" aria-hidden="true" />
          Nova Candidatura
        </Button>
      {/snippet}
    </PageHeader>

    <div class="@container">
      <div
        class="grid grid-cols-1 gap-4 @2xl:grid-cols-6 @5xl:grid-cols-12"
        aria-busy={loading}
        aria-label={loading ? 'Carregando métricas' : undefined}
      >
        {#if loading}
          {#each kpis as kpi (kpi.label)}
            <Skeleton
              class="h-32 rounded-xl motion-reduce:animate-none @2xl:col-span-2 @5xl:col-span-4"
              aria-hidden="true"
            />
          {/each}
          <Skeleton
            class="h-72 rounded-xl motion-reduce:animate-none @2xl:col-span-3 @5xl:col-span-8"
            aria-hidden="true"
          />
          <Skeleton
            class="h-40 rounded-xl motion-reduce:animate-none @2xl:col-span-3 @2xl:h-72 @5xl:col-span-4"
            aria-hidden="true"
          />
        {:else if loadError}
          <ErrorAlert
            class="col-span-full"
            title="Não foi possível carregar os dados de desempenho."
            message={loadError}
            onRetry={load}
          />
        {:else if !data || data.applications.length === 0}
          <Card.Root class="col-span-full rounded-2xl border-dashed py-14">
            <Card.Content class="flex flex-col items-center justify-center px-6 text-center">
              <div
                class="bg-primary/10 text-primary mb-4 flex h-12 w-12 items-center justify-center rounded-2xl"
              >
                <ChartColumn class="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 class="text-foreground text-base font-semibold">
                Ainda não há dados para análise
              </h2>
              <p class="text-muted-foreground mt-1 max-w-md text-sm">
                Crie sua primeira candidatura para acompanhar requisitos, aderência e atividade.
              </p>
              <Button
                onclick={() => router.navigate('/applications/new')}
                class="mt-5 rounded-xl px-4 py-2.5"
              >
                <FilePlusCorner class="size-4" aria-hidden="true" />
                Criar primeira candidatura
              </Button>
            </Card.Content>
          </Card.Root>
        {:else}
          <ApplicationFunnel items={data.applications} />

          <dl aria-label="Resumo de métricas" class="col-span-full grid grid-cols-subgrid gap-4">
            {#each kpis as kpi (kpi.label)}
              {@const Icon = kpi.icon}
              <Card.Root
                class="min-w-0 gap-2 px-(--card-spacing) shadow-xs @2xl:col-span-2 @5xl:col-span-4"
              >
                <dt class="text-muted-foreground flex items-center gap-2.5 text-xs font-medium">
                  <span class={['grid size-8 shrink-0 place-items-center rounded-lg', kpi.iconBg]}>
                    <Icon class="size-4" aria-hidden="true" />
                  </span>
                  {kpi.label}
                </dt>
                <dd>
                  <span
                    class={[
                      'font-display block text-3xl font-bold tracking-tight tabular-nums',
                      kpi.color
                    ]}
                  >
                    {kpi.value}
                  </span>
                  <span class="text-muted-foreground mt-1 block text-xs">{kpi.hint}</span>
                  {#if kpi.detail}
                    <span class="text-muted-foreground mt-1 block text-xs">{kpi.detail}</span>
                  {/if}
                </dd>
              </Card.Root>
            {/each}
          </dl>

          <ApplicationInsights {data} />

          <Card.Root class="min-w-0 shadow-xs @2xl:col-span-3 @5xl:col-span-6">
            <Card.Header>
              <h2 class="font-display text-base font-bold tracking-[-0.015em]">
                Maiores aderências
              </h2>
              <p class="text-muted-foreground text-xs">
                Top candidaturas avaliadas pela IA com maior pontuação de aderência.
              </p>
            </Card.Header>
            <Card.Content>
              {#if metrics.topApplications.length === 0}
                <p class="text-muted-foreground text-sm">
                  Nenhuma candidatura recebeu pontuação de aderência ainda.
                </p>
              {:else}
                <ul class="divide-border divide-y">
                  {#each metrics.topApplications as app (app.id)}
                    {@const stageLabel = STAGE_PRESENTATION[applicationStage(app)].label}
                    <li>
                      <button
                        type="button"
                        onclick={() => router.navigate(`/applications/${app.id}`)}
                        class="hover:bg-muted/80 flex w-full items-center justify-between gap-3 py-3 text-left transition-colors"
                      >
                        <div class="min-w-0">
                          <p class="text-foreground truncate text-sm font-medium">
                            {app.jobTitle}
                          </p>
                          <p class="text-muted-foreground mt-0.5 truncate text-xs">
                            {app.companyName || 'Empresa não informada'} · {stageLabel}
                          </p>
                        </div>
                        <div class="flex shrink-0 items-center gap-2">
                          {#if app.matchScore !== null}
                            <Badge
                              variant="outline"
                              class={`h-auto px-2.5 py-0.5 font-semibold ${getMatchBadgeClass(app.matchScore)}`}
                            >
                              {app.matchScore}%
                            </Badge>
                          {/if}
                          <ArrowUpRight class="text-muted-foreground h-4 w-4" aria-hidden="true" />
                        </div>
                      </button>
                    </li>
                  {/each}
                </ul>
              {/if}
            </Card.Content>
          </Card.Root>
        {/if}
      </div>
    </div>
  </div>
</div>
