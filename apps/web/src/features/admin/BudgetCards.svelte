<script lang="ts">
  import { MICROS_PER_USD, type AdminSettings } from '@contrate-me/shared';
  import * as Card from '$lib/components/ui/card/index.js';
  import SpendProgress from '../settings/general/SpendProgress.svelte';
  import AmountField from './AmountField.svelte';
  import { spendLabel } from './people.js';
  import type { AdminPanel } from './state/admin-panel.svelte.js';

  let { panel, settings }: { panel: AdminPanel; settings: AdminSettings } = $props();
</script>

<div class="grid gap-4 lg:grid-cols-2">
  <Card.Root>
    <Card.Header>
      <Card.Title><h2>Gasto do app neste mês</h2></Card.Title>
      <Card.Description>Estimativa da IA usada por todas as pessoas.</Card.Description>
    </Card.Header>
    <Card.Content class="space-y-5">
      <p class="font-display text-foreground text-3xl font-bold tracking-[-0.025em] tabular-nums">
        {spendLabel(settings.monthSpentUsd, null)}
      </p>
      {#if settings.monthlyBudgetUsd !== null}
        <SpendProgress
          spentMicros={settings.monthSpentUsd * MICROS_PER_USD}
          limitUsd={settings.monthlyBudgetUsd}
          label="Uso do orçamento mensal do app"
        />
      {:else}
        <p class="text-warning text-[0.8125rem]">
          Sem orçamento: nada limita o gasto total do app.
        </p>
      {/if}
      <AmountField
        id="monthly-budget-usd"
        label="Orçamento mensal do app (US$)"
        description="Avisa em 80% e bloqueia a IA para todo mundo em 100%. Deixe vazio para não limitar."
        value={settings.monthlyBudgetUsd}
        disabled={panel.saving}
        onSave={(monthlyBudgetUsd) =>
          panel.saveSettings(
            { monthlyBudgetUsd },
            monthlyBudgetUsd === null ? 'Orçamento do app removido.' : 'Orçamento do app salvo!'
          )}
      />
    </Card.Content>
  </Card.Root>

  <Card.Root>
    <Card.Header>
      <Card.Title><h2>Limite padrão por pessoa</h2></Card.Title>
      <Card.Description>
        Vale para quem não tem um limite próprio. Para mudar o de alguém, clique no gasto da pessoa
        na lista.
      </Card.Description>
    </Card.Header>
    <Card.Content>
      <AmountField
        id="default-user-limit-usd"
        label="Limite mensal padrão (US$)"
        description="Deixe vazio para não limitar."
        value={settings.defaultUserLimitUsd}
        disabled={panel.saving}
        onSave={(defaultUserLimitUsd) =>
          panel.saveSettings(
            { defaultUserLimitUsd },
            defaultUserLimitUsd === null ? 'Limite padrão removido.' : 'Limite padrão salvo!'
          )}
      />
    </Card.Content>
  </Card.Root>
</div>
