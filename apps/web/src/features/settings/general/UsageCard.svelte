<script lang="ts">
  import { onMount } from 'svelte';
  import { Activity, ChevronDown, RefreshCw, Save } from '@lucide/svelte';
  import type { UsageQualityRow, UsageSummary } from '@contrate-me/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import { Separator } from '$lib/components/ui/separator/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import * as Table from '$lib/components/ui/table/index.js';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { formatNumber, formatPercent } from '$lib/format.js';
  import { toast } from '$lib/toast.svelte.js';
  import {
    budgetProgress,
    currentMonthRange,
    formatBudgetInput,
    formatCallsCount,
    formatCostEstimate,
    formatIsoCalendarDate,
    formatMicrosUsd,
    formatRejections,
    modelDisplayName,
    parseBudgetInput,
    stepDisplayName
  } from './usage-format.js';

  let summary = $state<UsageSummary | null>(null);
  let qualityRows = $state<UsageQualityRow[] | null>(null);
  let qualityOpen = $state(false);
  let loadingQuality = $state(false);
  let loading = $state(true);
  let refreshing = $state(false);
  let loadError = $state('');

  const storedBudget = $derived(appState.settings?.monthlyBudgetUsd ?? null);
  let budgetInput = $state(formatBudgetInput(appState.settings?.monthlyBudgetUsd));
  let budgetEdited = $state(false);
  let budgetError = $state('');
  let savingBudget = $state(false);

  $effect(() => {
    const next = formatBudgetInput(storedBudget);
    if (!budgetEdited) {
      budgetInput = next;
    }
  });

  const budgetState = $derived(budgetProgress(summary?.totals.estCostMicros ?? 0, storedBudget));
  const budgetDirty = $derived(budgetInput.trim() !== formatBudgetInput(storedBudget));

  async function saveBudget(event?: SubmitEvent) {
    event?.preventDefault();
    if (savingBudget) return;
    const parsed = parseBudgetInput(budgetInput);
    if (!parsed.ok) {
      budgetError = parsed.error;
      return;
    }
    budgetError = '';
    savingBudget = true;
    try {
      const updated = await api.updateSettings({ monthlyBudgetUsd: parsed.value });
      appState.setSettings(updated);
      budgetInput = formatBudgetInput(updated.monthlyBudgetUsd);
      budgetEdited = false;
      toast.success(
        updated.monthlyBudgetUsd === null ? 'Orçamento mensal removido.' : 'Orçamento mensal salvo!'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao salvar orçamento mensal.');
    } finally {
      savingBudget = false;
    }
  }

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

      {#if summary.totals.calls > 0}
        <Collapsible.Root
          open={qualityOpen}
          onOpenChange={onQualityOpenChange}
          class="border-border mt-5 rounded-xl border"
        >
          <Collapsible.Trigger
            class="text-foreground hover:bg-muted/50 flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium transition"
          >
            <span>Qualidade das respostas</span>
            <ChevronDown
              class={`text-muted-foreground size-4 transition-transform ${qualityOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </Collapsible.Trigger>
          <Collapsible.Content class="border-border border-t px-4 py-3">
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

      <p class="text-muted-foreground mt-4 text-xs">
        Valores estimados com base nos preços de referência de {formatIsoCalendarDate(
          summary.pricingAsOf
        )}.
      </p>
    {/if}

    <Separator class="my-5" />

    <form onsubmit={saveBudget} class="space-y-3" data-testid="budget-form">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Label for="monthly-budget-usd" class="text-sm font-medium">
            Orçamento mensal de IA (US$)
          </Label>
          <p class="text-muted-foreground mt-0.5 text-xs">
            Deixe vazio para não limitar. Avisa em 80% e bloqueia novas chamadas em 100%.
          </p>
        </div>
        {#if budgetState.level === 'exceeded'}
          <Badge variant="outline" class="border-danger/30 bg-danger/10 text-danger text-[11px]">
            Orçamento atingido
          </Badge>
        {:else if budgetState.level === 'warning'}
          <Badge variant="outline" class="border-warning/30 bg-warning/10 text-warning text-[11px]">
            {formatPercent(budgetState.ratio)} usado
          </Badge>
        {/if}
      </div>

      {#if storedBudget !== null && summary}
        <div class="space-y-1.5" data-testid="budget-progress">
          <div class="text-muted-foreground flex items-center justify-between text-xs tabular-nums">
            <span>{formatMicrosUsd(summary.totals.estCostMicros)} usados</span>
            <span>Limite: US$ {formatBudgetInput(storedBudget)}</span>
          </div>
          <Progress
            value={budgetState.percent}
            max={100}
            class={budgetState.level === 'exceeded'
              ? '[&>div]:bg-danger'
              : budgetState.level === 'warning'
                ? '[&>div]:bg-warning'
                : ''}
            aria-label="Uso do orçamento mensal de IA"
          />
        </div>
      {/if}

      <div class="flex flex-wrap items-start gap-2">
        <div class="min-w-40 flex-1 sm:max-w-52">
          <Input
            id="monthly-budget-usd"
            type="text"
            inputmode="decimal"
            placeholder="Sem limite (ex.: 5,00)"
            value={budgetInput}
            oninput={(event) => {
              budgetInput = event.currentTarget.value;
              budgetEdited = true;
              budgetError = '';
            }}
            disabled={savingBudget}
            aria-invalid={budgetError ? 'true' : undefined}
          />
          {#if budgetError}
            <p class="text-danger mt-1 text-xs" role="alert">{budgetError}</p>
          {/if}
        </div>
        <Button type="submit" size="sm" variant="outline" disabled={savingBudget || !budgetDirty}>
          <Save class="size-3.5" aria-hidden="true" />
          {savingBudget ? 'Salvando...' : 'Salvar limite'}
        </Button>
      </div>
    </form>
  </Card.Content>
</Card.Root>
