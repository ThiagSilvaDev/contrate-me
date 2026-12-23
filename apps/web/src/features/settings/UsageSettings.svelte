<script lang="ts">
  import { onMount } from 'svelte';
  import { ChevronDown, RefreshCw } from '@lucide/svelte';
  import type { UsageQualityRow, UsageSummary } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import * as Table from '$lib/components/ui/table/index.js';
  import SpendProgress from './general/SpendProgress.svelte';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { formatNumber, formatPercent } from '$lib/format.js';
  import { toast } from '$lib/toast.svelte.js';
  import {
    budgetProgress,
    currentMonthRange,
    formatCallsCount,
    formatIsoCalendarDate,
    formatMicrosUsd,
    formatRejections,
    modelDisplayName,
    stepDisplayName
  } from './general/usage-format.js';

  let summary = $state<UsageSummary | null>(null);
  let qualityRows = $state<UsageQualityRow[] | null>(null);
  let qualityOpen = $state(false);
  let loadingQuality = $state(false);
  let loading = $state(true);
  let refreshing = $state(false);
  let loadError = $state('');

  const limit = $derived(appState.settings?.monthlyLimitUsd ?? null);
  const limitState = $derived(budgetProgress(summary?.totals.estCostMicros ?? 0, limit));

  async function loadQuality() {
    loadingQuality = true;
    try {
      const { from, to } = currentMonthRange();
      const stepSummary = await api.getUsage({ from, to, groupBy: 'step' });
      qualityRows = stepSummary.quality ?? [];
    } catch {
      qualityRows = [];
    } finally {
      loadingQuality = false;
    }
  }

  async function loadUsage(manual = false) {
    if (manual) refreshing = true;
    else loading = true;
    loadError = '';
    try {
      const { from, to } = currentMonthRange();
      summary = await api.getUsage({ from, to, groupBy: 'model' });
      if (qualityOpen) {
        await loadQuality();
      } else {
        qualityRows = null;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Não foi possível carregar o uso de IA.';
      loadError = message;
      if (manual) toast.error(message);
    } finally {
      loading = false;
      refreshing = false;
    }
  }

  function onQualityOpenChange(open: boolean) {
    qualityOpen = open;
    if (open && qualityRows === null && !loadingQuality) {
      void loadQuality();
    }
  }

  onMount(() => {
    void appState.loadSettings().catch(() => {});
    void loadUsage(false);
  });
</script>

<div class="divide-border/75 divide-y" data-testid="usage-card">
  <!-- Monthly summary -->
  <div class="space-y-4 pb-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-foreground text-sm font-medium">Resumo do mês</h3>
        <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
          Seu gasto estimado e suas chamadas de IA neste mês.
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        class="rounded-lg"
        onclick={() => void loadUsage(true)}
        disabled={loading || refreshing}
      >
        <RefreshCw class={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
        Atualizar
      </Button>
    </div>

    {#if loading && !summary}
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Skeleton class="h-16 rounded-lg" />
        <Skeleton class="h-16 rounded-lg" />
        <Skeleton class="h-16 rounded-lg" />
      </div>
    {:else if loadError && !summary}
      <p class="text-danger text-sm">{loadError}</p>
    {:else if summary}
      <dl
        class="border-border/70 divide-border/70 grid grid-cols-1 divide-y border-y sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        <div class="py-3.5 sm:pr-4">
          <dt class="text-muted-foreground text-[0.8125rem]">Gasto do mês</dt>
          <dd class="text-foreground mt-1 text-lg font-semibold tabular-nums">
            {formatMicrosUsd(summary.totals.estCostMicros)}
          </dd>
          <dd class="text-muted-foreground mt-0.5 text-xs">Estimativa acumulada</dd>
        </div>

        <div class="py-3.5 sm:px-4">
          <dt class="text-muted-foreground text-[0.8125rem]">Chamadas</dt>
          <dd class="text-foreground mt-1 text-lg font-semibold tabular-nums">
            {formatCallsCount(summary.totals.calls)}
          </dd>
          <dd class="text-muted-foreground mt-0.5 text-xs tabular-nums">
            {formatNumber(summary.totals.promptTokens)} entrada · {formatNumber(
              summary.totals.completionTokens
            )} saída
          </dd>
        </div>

        <div class="py-3.5 sm:pl-4">
          <dt class="text-muted-foreground text-[0.8125rem]">Falhas</dt>
          <dd
            class={[
              'mt-1 text-lg font-semibold tabular-nums',
              summary.totals.failedCalls > 0 ? 'text-warning' : 'text-foreground'
            ]}
          >
            {formatNumber(summary.totals.failedCalls)}
          </dd>
          {#if summary.totals.abortedCalls > 0}
            <dd class="text-muted-foreground mt-0.5 text-xs tabular-nums">
              {formatNumber(summary.totals.abortedCalls)} interrompidas
            </dd>
          {/if}
        </div>
      </dl>

      {#if summary.rows.length > 0}
        <div class="overflow-x-auto">
          <Table.Root>
            <Table.Header>
              <Table.Row>
                <Table.Head>Modelo</Table.Head>
                <Table.Head class="text-right">Chamadas</Table.Head>
                <!-- Phones keep what fits: the totals above already show failures and tokens. -->
                <Table.Head class="text-right max-sm:hidden">Falhas</Table.Head>
                <Table.Head class="text-right max-sm:hidden">Tokens</Table.Head>
                <Table.Head class="text-right">Custo est.</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {#each summary.rows as row (row.key)}
                <Table.Row>
                  <Table.Cell class="font-medium">{modelDisplayName(row.key)}</Table.Cell>
                  <Table.Cell class="text-right tabular-nums">{formatNumber(row.calls)}</Table.Cell>
                  <Table.Cell class="text-right tabular-nums max-sm:hidden">
                    {formatNumber(row.failedCalls)}
                  </Table.Cell>
                  <Table.Cell class="text-muted-foreground text-right tabular-nums max-sm:hidden">
                    {formatNumber(row.promptTokens + row.completionTokens)}
                  </Table.Cell>
                  <Table.Cell class="text-right font-medium tabular-nums">
                    {formatMicrosUsd(row.estCostMicros)}
                  </Table.Cell>
                </Table.Row>
              {/each}
            </Table.Body>
          </Table.Root>
        </div>
      {:else}
        <p class="text-muted-foreground text-sm">Nenhuma chamada de IA registrada neste mês.</p>
      {/if}

      {#if summary.totals.calls > 0}
        <Collapsible.Root
          open={qualityOpen}
          onOpenChange={onQualityOpenChange}
          class="border-border/75 rounded-xl border"
        >
          <Collapsible.Trigger
            class="text-foreground hover:bg-muted/50 flex w-full items-center justify-between rounded-xl px-4 py-2.5 text-left text-sm font-medium transition-colors duration-150"
          >
            <span>Qualidade das respostas</span>
            <ChevronDown
              class={`text-muted-foreground size-4 transition-transform duration-150 ${qualityOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </Collapsible.Trigger>
          <Collapsible.Content class="border-border/75 border-t px-4 py-3">
            {#if loadingQuality && qualityRows === null}
              <Skeleton class="h-24 rounded-lg" />
            {:else if qualityRows && qualityRows.length > 0}
              <div class="overflow-x-auto">
                <Table.Root>
                  <Table.Header>
                    <Table.Row>
                      <Table.Head>Etapa</Table.Head>
                      <Table.Head>Modelo</Table.Head>
                      <Table.Head class="text-right">Chamadas</Table.Head>
                      <Table.Head class="text-right">Retry</Table.Head>
                      <Table.Head class="text-right">JSON inválido</Table.Head>
                      <Table.Head>Rejeições</Table.Head>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {#each qualityRows as item (`${item.step}:${item.model}`)}
                      <Table.Row>
                        <Table.Cell class="font-medium">{stepDisplayName(item.step)}</Table.Cell>
                        <Table.Cell class="text-muted-foreground">
                          {modelDisplayName(item.model)}
                        </Table.Cell>
                        <Table.Cell class="text-right tabular-nums">
                          {formatNumber(item.calls)}
                        </Table.Cell>
                        <Table.Cell class="text-right tabular-nums">
                          {formatPercent(item.retryRate)}
                        </Table.Cell>
                        <Table.Cell class="text-right tabular-nums">
                          {formatPercent(item.invalidJsonRate)}
                        </Table.Cell>
                        <Table.Cell class="text-muted-foreground text-xs">
                          {formatRejections(item.rejections)}
                        </Table.Cell>
                      </Table.Row>
                    {/each}
                  </Table.Body>
                </Table.Root>
              </div>
            {:else}
              <p class="text-muted-foreground text-xs">
                Nenhum dado de qualidade disponível neste período.
              </p>
            {/if}
          </Collapsible.Content>
        </Collapsible.Root>
      {/if}

      <p class="text-muted-foreground text-xs">
        Valores estimados com base nos preços de referência de {formatIsoCalendarDate(
          summary.pricingAsOf
        )}.
      </p>
    {/if}
  </div>

  <!-- Monthly limit, set by an admin -->
  <div class="space-y-3.5 pt-6" data-testid="limit-card">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 class="text-foreground text-sm font-medium">Seu limite mensal de IA</h3>
        <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
          {#if limit === null}
            Você não tem um limite próprio. O orçamento mensal do app ainda pode bloquear a IA.
          {:else}
            Avisa em 80% e bloqueia novas chamadas em 100%. Recomeça no dia 1º de cada mês, no
            horário UTC. Quem administra o app pode mudar este valor.
          {/if}
        </p>
      </div>
      {#if limitState.level === 'exceeded'}
        <span class="text-danger text-[0.8125rem] font-medium">Limite atingido</span>
      {:else if limitState.level === 'warning'}
        <span class="text-warning text-[0.8125rem] font-medium tabular-nums">
          {formatPercent(limitState.ratio)} usado
        </span>
      {/if}
    </div>

    {#if limit !== null && summary}
      <SpendProgress
        spentMicros={summary.totals.estCostMicros}
        limitUsd={limit}
        label="Uso do seu limite mensal de IA"
      />
    {/if}
  </div>
</div>
