<script lang="ts">
  import { Save } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { formatBudgetInput, parseBudgetInput } from '../settings/general/usage-format.js';

  interface Props {
    id: string;
    label: string;
    description: string;
    /** Stored amount in USD; null means no cap. */
    value: number | null;
    /** Another change is being saved. */
    disabled?: boolean;
    /** Saves the amount and says whether it worked. */
    onSave: (value: number | null) => Promise<boolean>;
  }

  let { id, label, description, value, disabled = false, onSave }: Props = $props();

  /** Text being typed; null follows the stored amount. */
  let typed = $state<string | null>(null);
  let error = $state('');
  let saving = $state(false);

  const stored = $derived(formatBudgetInput(value));
  const input = $derived(typed ?? stored);

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (saving || disabled) return;
    const parsed = parseBudgetInput(input);
    if (!parsed.ok) {
      error = parsed.error;
      return;
    }
    saving = true;
    if (await onSave(parsed.value)) typed = null;
    saving = false;
  }
</script>

<form onsubmit={save} class="space-y-3">
  <div>
    <Label for={id} class="text-foreground text-sm font-medium">{label}</Label>
    <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">{description}</p>
  </div>
  <div class="flex flex-wrap items-start gap-2">
    <div class="min-w-44 flex-1 sm:max-w-56">
      <Input
        {id}
        type="text"
        inputmode="decimal"
        placeholder="Sem limite (ex.: 5,00)"
        class="h-9 rounded-lg"
        value={input}
        oninput={(event) => {
          typed = event.currentTarget.value;
          error = '';
        }}
        disabled={saving}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {#if error}
        <p id={`${id}-error`} class="text-danger mt-1 text-xs" role="alert">{error}</p>
      {/if}
    </div>
    <Button
      type="submit"
      size="sm"
      variant="outline"
      class="h-9 rounded-lg"
      disabled={disabled || saving || input.trim() === stored}
    >
      <Save class="size-3.5" aria-hidden="true" />
      {saving ? 'Salvando…' : 'Salvar'}
    </Button>
  </div>
</form>
