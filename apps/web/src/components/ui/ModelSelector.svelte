<script lang="ts">
  import type { ModelChoice, ReasoningEffort } from '@contrate-me/shared';
  import { Label } from '$lib/components/ui/label/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import { cn } from '$lib/utils.js';

  /**
   * Every AI step runs on DeepSeek Flash; this picks only its thinking level.
   * `cards` is the labeled settings form, `select` the compact inline picker.
   */
  interface ReasoningOption {
    value: ReasoningEffort;
    shortLabel: string;
  }

  const REASONING_OPTIONS: readonly ReasoningOption[] = [
    { value: 'off', shortLabel: 'Sem raciocínio' },
    { value: 'low', shortLabel: 'Raciocínio baixo' },
    { value: 'high', shortLabel: 'Raciocínio alto' },
    { value: 'max', shortLabel: 'Raciocínio máximo' }
  ];

  interface Props {
    variant?: 'select' | 'cards';
    value: ModelChoice;
    onchange: (choice: ModelChoice) => void;
    disabled?: boolean;
    id?: string;
    name?: string;
    ariaLabel?: string;
    class?: string;
  }

  let {
    variant = 'select',
    value,
    onchange,
    disabled = false,
    id,
    name = 'model',
    ariaLabel,
    class: className = ''
  }: Props = $props();

  const selectedReasoning = $derived(
    REASONING_OPTIONS.find((opt) => opt.value === value.reasoning) ?? REASONING_OPTIONS[0]
  );
  const reasoningId = $derived(id ?? `${name}-reasoning`);

  function setReasoning(next: string) {
    if (next) onchange({ model: 'deepseek-flash', reasoning: next as ReasoningEffort });
  }
</script>

{#snippet reasoningSelect(triggerClass: string)}
  <Select.Root type="single" value={value.reasoning} {disabled} onValueChange={setReasoning}>
    <Select.Trigger
      id={reasoningId}
      size="sm"
      aria-label={ariaLabel ?? 'Raciocínio'}
      class={cn('bg-card text-foreground min-w-[150px] text-xs font-medium', triggerClass)}
    >
      <span class="truncate">{selectedReasoning.shortLabel}</span>
    </Select.Trigger>
    <Select.Content>
      {#each REASONING_OPTIONS as option (option.value)}
        <Select.Item value={option.value} label={option.shortLabel} class="text-xs">
          {option.shortLabel}
        </Select.Item>
      {/each}
    </Select.Content>
  </Select.Root>
{/snippet}

{#if variant === 'cards'}
  <div class={cn('space-y-2', className)}>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Label for={reasoningId} class="text-sm font-medium">Raciocínio</Label>
      {@render reasoningSelect('h-9 w-48')}
    </div>
    <p class="text-muted-foreground text-xs">
      Tudo roda no DeepSeek Flash. Com raciocínio, o modelo pensa antes de responder: respostas mais
      cuidadosas, porém mais lentas e caras.
    </p>
  </div>
{:else}
  {@render reasoningSelect(className)}
{/if}
