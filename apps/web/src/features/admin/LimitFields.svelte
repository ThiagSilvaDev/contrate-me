<script lang="ts">
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import * as RadioGroup from '$lib/components/ui/radio-group/index.js';
  import { limitLabel, type LimitDraft } from './people.js';

  interface Props {
    draft: LimitDraft;
    defaultUsd: number | null;
    /** Cleared here when the person changes the limit. */
    error: string;
  }

  let { draft = $bindable(), defaultUsd, error = $bindable() }: Props = $props();

  const options = $derived([
    { value: 'default', label: limitLabel({ kind: 'default' }, defaultUsd) },
    { value: 'custom', label: 'Valor próprio' },
    { value: 'none', label: 'Sem limite próprio (só o orçamento do app)' }
  ]);
</script>

<div class="space-y-4">
  <RadioGroup.Root
    bind:value={draft.kind}
    onValueChange={() => (error = '')}
    class="gap-3"
    aria-label="Limite mensal de IA"
  >
    {#each options as option (option.value)}
      <div class="flex items-center gap-2.5">
        <RadioGroup.Item value={option.value} id={`limit-${option.value}`} />
        <Label for={`limit-${option.value}`} class="text-sm font-normal">{option.label}</Label>
      </div>
    {/each}
  </RadioGroup.Root>

  {#if draft.kind === 'custom'}
    <div class="space-y-2">
      <Label for="limit-amount">Limite por mês (US$)</Label>
      <Input
        id="limit-amount"
        inputmode="decimal"
        placeholder="5,00"
        bind:value={draft.amount}
        oninput={() => (error = '')}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? 'limit-error' : undefined}
      />
      {#if error}
        <p id="limit-error" class="text-danger text-xs" role="alert">{error}</p>
      {/if}
    </div>
  {/if}
</div>
