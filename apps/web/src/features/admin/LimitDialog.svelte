<script lang="ts">
  import type { Invite, UserLimit } from '@contrate-me/shared';
  import Modal from '$lib/components/composed/Modal.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import * as RadioGroup from '$lib/components/ui/radio-group/index.js';
  import { formatBudgetInput, parseBudgetInput } from '../settings/general/usage-format.js';
  import { limitLabel } from './people.js';

  interface Props {
    person: Invite;
    defaultUsd: number | null;
    saving: boolean;
    onSave: (limit: UserLimit) => void;
    onClose: () => void;
  }

  let { person, defaultUsd, saving, onSave, onClose }: Props = $props();

  // The dialog is mounted for one person at a time, so it starts from what they have.
  // svelte-ignore state_referenced_locally
  let kind = $state<UserLimit['kind']>(person.limit.kind);
  // svelte-ignore state_referenced_locally
  let amount = $state(person.limit.kind === 'custom' ? formatBudgetInput(person.limit.usd) : '');
  let error = $state('');

  const options = $derived([
    { value: 'default', label: limitLabel({ kind: 'default' }, defaultUsd) },
    { value: 'custom', label: 'Valor próprio' },
    { value: 'none', label: 'Sem limite próprio (só o orçamento do app)' }
  ]);

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (kind !== 'custom') {
      onSave({ kind });
      return;
    }
    const parsed = parseBudgetInput(amount);
    if (!parsed.ok || parsed.value === null) {
      error = parsed.ok ? 'Informe o valor do limite (ex.: 5,00).' : parsed.error;
      return;
    }
    onSave({ kind, usd: parsed.value });
  }
</script>

<Modal open={true} {onClose} disabled={saving} titleId="limit-title" maxWidthClass="max-w-md">
  <form onsubmit={submit} class="space-y-5 p-6">
    <div>
      <h2 id="limit-title" class="text-base font-semibold">Limite mensal de IA</h2>
      <p class="text-muted-foreground mt-1 text-sm break-all">{person.email}</p>
    </div>

    <RadioGroup.Root bind:value={kind} class="gap-3">
      {#each options as option (option.value)}
        <div class="flex items-center gap-2.5">
          <RadioGroup.Item value={option.value} id={`limit-${option.value}`} />
          <Label for={`limit-${option.value}`} class="text-sm font-normal">{option.label}</Label>
        </div>
      {/each}
    </RadioGroup.Root>

    {#if kind === 'custom'}
      <div class="space-y-2">
        <Label for="limit-amount">Limite por mês (US$)</Label>
        <Input
          id="limit-amount"
          inputmode="decimal"
          placeholder="5,00"
          bind:value={amount}
          oninput={() => (error = '')}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? 'limit-error' : undefined}
        />
        {#if error}
          <p id="limit-error" class="text-danger text-xs" role="alert">{error}</p>
        {/if}
      </div>
    {/if}

    <div class="flex justify-end gap-2">
      <Button type="button" variant="ghost" onclick={onClose} disabled={saving}>Cancelar</Button>
      <Button type="submit" disabled={saving}>{saving ? 'Salvando…' : 'Salvar limite'}</Button>
    </div>
  </form>
</Modal>
