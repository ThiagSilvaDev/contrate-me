<script lang="ts">
  import { onMount } from 'svelte';
  import { Activity, RefreshCw } from '@lucide/svelte';
  import type { UsageSummary } from '@contrate-me/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import * as Table from '$lib/components/ui/table/index.js';
  import { api } from '$lib/api/index.js';
  import { formatNumber } from '$lib/format.js';
  import { toast } from '$lib/toast.svelte.js';
  import {
    currentMonthRange,
    formatCallsCount,
    formatCostEstimate,
    formatIsoCalendarDate,
    formatMicrosUsd,
    modelDisplayName
  } from './usage-format.js';

  let summary = $state<UsageSummary | null>(null);
  let loading = $state(true);
  let refreshing = $state(false);
  let loadError = $state('');

  async function loadUsage(manual = false) {
    if (manual) refreshing = true;
    else loading = true;
    loadError = '';
    try {
      const { from, to } = currentMonthRange();
      summary = await api.getUsage({ from, to, groupBy: 'model' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Não foi possível carregar o uso de IA.';
      loadError = message;
      if (manual) toast.error(message);
    } finally {
      loading = false;
      refreshing = false;
    }
  }

  onMount(() => {
    void loadUsage(false);
  });
</script>

<Card.Root class="rounded-2xl py-6" data-testid="usage-card">
  <Card.Content class="px-6">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <Activity class="text-primary h-5 w-5" aria-hidden="true" />
        <div>
          <h3 class="text-card-foreground text-base font-semibold">Uso de IA</h3>
          <p class="text-muted-foreground text-xs">
            Gasto estimado e chamadas registradas neste mês
          </p>
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        onclick={() => void loadUsage(true)}
        disabled={loading || refreshing}
      >
        <RefreshCw class={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
        Atualizar
      </Button>
    </div>

    {#if loading && !summary}
      <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Skeleton class="h-20 rounded-xl" />
        <Skeleton class="h-20 rounded-xl" />
        <Skeleton class="h-20 rounded-xl" />
      </div>
    {:else if loadError && !summary}
      <p class="text-danger mt-4 text-sm">{loadError}</p>
    {:else if summary}
      <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div class="border-border bg-muted/50 rounded-xl border p-4">
          <span class="text-muted-foreground text-xs font-medium">Gasto do mês</span>
          <p class="text-foreground mt-1.5 text-lg font-semibold tabular-nums">
            {formatCostEstimate(summary.totals.estCostMicros)}
          </p>
        </div>

        <div class="border-border bg-muted/50 rounded-xl border p-4">
          <span class="text-muted-foreground text-xs font-medium">Chamadas</span>
          <p class="text-foreground mt-1.5 text-lg font-semibold tabular-nums">
            {formatCallsCount(summary.totals.calls)}
          </p>
          <p class="text-muted-foreground mt-0.5 text-xs tabular-nums">
            {formatNumber(summary.totals.promptTokens)} entrada · {formatNumber(
              summary.totals.completionTokens
            )} saída
          </p>
        </div>

        <div class="border-border bg-muted/50 rounded-xl border p-4">
          <div class="flex items-center justify-between gap-2">
            <span class="text-muted-foreground text-xs font-medium">Falhas</span>
            {#if summary.totals.failedCalls > 0}
              <Badge
                variant="outline"
                class="border-warning/25 bg-warning/10 text-warning text-[11px]"
              >
                Atenção
              </Badge>
            {/if}
          </div>
          <p class="text-foreground mt-1.5 text-lg font-semibold tabular-nums">
            {formatNumber(summary.totals.failedCalls)}
          </p>
          {#if summary.totals.abortedCalls > 0}
            <p class="text-muted-foreground mt-0.5 text-xs tabular-nums">
              {formatNumber(summary.totals.abortedCalls)} interrompidas
            </p>
          {/if}
        </div>
      </div>

      {#if summary.rows.length > 0}
        <div class="mt-5 overflow-x-auto">
          <Table.Root>
            <Table.Header>
              <Table.Row>
                <Table.Head>Modelo</Table.Head>
                <Table.Head class="text-right">Chamadas</Table.Head>
                <Table.Head class="text-right">Falhas</Table.Head>
                <Table.Head class="text-right">Tokens</Table.Head>
                <Table.Head class="text-right">Custo est.</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {#each summary.rows as row (row.key)}
                <Table.Row>
                  <Table.Cell class="font-medium">{modelDisplayName(row.key)}</Table.Cell>
                  <Table.Cell class="text-right tabular-nums">{formatNumber(row.calls)}</Table.Cell>
                  <Table.Cell class="text-right tabular-nums">
                    {formatNumber(row.failedCalls)}
                  </Table.Cell>
                  <Table.Cell class="text-muted-foreground text-right tabular-nums">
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
        <p class="text-muted-foreground mt-4 text-sm">
          Nenhuma chamada de IA registrada neste mês.
        </p>
      {/if}

      <p class="text-muted-foreground mt-4 text-xs">
        Valores estimados com base nos preços de referência de {formatIsoCalendarDate(
          summary.pricingAsOf
        )}.
      </p>
    {/if}
  </Card.Content>
</Card.Root>
