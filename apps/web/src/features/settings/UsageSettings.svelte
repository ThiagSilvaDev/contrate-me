<script lang="ts">
  import { onMount } from 'svelte';
  import { ChevronDown, RefreshCw, Save } from '@lucide/svelte';
  import type { UsageQualityRow, UsageSummary } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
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
    formatIsoCalendarDate,
    formatMicrosUsd,
    formatRejections,
    modelDisplayName,
    parseBudgetInput,
    stepDisplayName
  } from './general/usage-format.js';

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
          Gasto estimado e chamadas de IA registradas neste mês.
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

  <!-- Monthly budget -->
  <form onsubmit={saveBudget} class="space-y-3.5 pt-6" data-testid="budget-form">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <Label for="monthly-budget-usd" class="text-foreground text-sm font-medium">
          Orçamento mensal de IA (US$)
        </Label>
        <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
          Deixe vazio para não limitar. Avisa em 80% e bloqueia novas chamadas em 100%.
        </p>
      </div>
      {#if budgetState.level === 'exceeded'}
        <span class="text-danger text-[0.8125rem] font-medium">Orçamento atingido</span>
      {:else if budgetState.level === 'warning'}
        <span class="text-warning text-[0.8125rem] font-medium tabular-nums">
          {formatPercent(budgetState.ratio)} usado
        </span>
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
      <div class="min-w-44 flex-1 sm:max-w-56">
        <Input
          id="monthly-budget-usd"
          type="text"
          inputmode="decimal"
          placeholder="Sem limite (ex.: 5,00)"
          class="h-9 rounded-lg"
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
      <Button
        type="submit"
        size="sm"
        variant="outline"
        class="h-9 rounded-lg"
        disabled={savingBudget || !budgetDirty}
      >
        <Save class="size-3.5" aria-hidden="true" />
        {savingBudget ? 'Salvando…' : 'Salvar limite'}
      </Button>
    </div>
  </form>
</div>
