<script lang="ts">
  import type { DeepSeekModel, ModelChoice, ReasoningEffort } from '@contrate-me/shared';
  import { Label } from '$lib/components/ui/label/index.js';
  import * as RadioGroup from '$lib/components/ui/radio-group/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import { cn } from '$lib/utils.js';

  interface ModelOption {
    value: DeepSeekModel;
    label: string;
    shortLabel: string;
    description: string;
  }

  interface ReasoningOption {
    value: ReasoningEffort;
    shortLabel: string;
  }

  const MODEL_OPTIONS: readonly ModelOption[] = [
    {
      value: 'deepseek-flash',
      label: 'DeepSeek Flash',
      shortLabel: 'Flash · Rápido',
      description: 'Rápido e barato. Recomendado para o dia a dia.'
    },
    {
      value: 'deepseek-v4-pro',
      label: 'DeepSeek V4 Pro',
      shortLabel: 'Pro · Mais capaz',
      description: 'Mais capaz para vagas e perfis complexos, com custo cerca de 3× maior.'
    }
  ];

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

  const selectedModel = $derived(
    MODEL_OPTIONS.find((opt) => opt.value === value.model) ?? MODEL_OPTIONS[0]
  );
  const selectedReasoning = $derived(
    REASONING_OPTIONS.find((opt) => opt.value === value.reasoning) ?? REASONING_OPTIONS[0]
  );
  const reasoningId = $derived(`${id ?? name}-reasoning`);

  function setModel(next: string) {
    if (next) onchange({ ...value, model: next as DeepSeekModel });
  }

  function setReasoning(next: string) {
    if (next) onchange({ ...value, reasoning: next as ReasoningEffort });
  }
</script>

{#snippet reasoningSelect(triggerClass: string)}
  <Select.Root type="single" value={value.reasoning} {disabled} onValueChange={setReasoning}>
    <Select.Trigger
      id={reasoningId}
      size="sm"
      aria-label={ariaLabel ? `${ariaLabel}: raciocínio` : 'Raciocínio'}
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
  <div class={cn('space-y-3', className)}>
    <RadioGroup.Root
      value={value.model}
      {name}
      {disabled}
      onValueChange={setModel}
      aria-label={ariaLabel || 'Modelo DeepSeek'}
      class="grid grid-cols-1 gap-3 sm:grid-cols-2"
    >
      {#each MODEL_OPTIONS as option (option.value)}
        <label
          for={`${name}-${option.value}`}
          class={cn(
            'cursor-pointer rounded-xl border p-4 transition',
            value.model === option.value
              ? 'border-primary bg-primary/5 dark:bg-primary/15'
              : 'border-border bg-card hover:border-muted-foreground/40',
            disabled && 'opacity-60'
          )}
        >
          <div class="flex items-center justify-between">
            <span class="text-foreground text-sm font-semibold">
              {option.label}
              <span class="text-muted-foreground ml-1 font-mono text-xs font-normal">
                {option.value}
              </span>
            </span>
            <RadioGroup.Item id={`${name}-${option.value}`} value={option.value} />
          </div>
          <p class="text-muted-foreground mt-1.5 text-xs">{option.description}</p>
        </label>
      {/each}
    </RadioGroup.Root>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Label for={reasoningId} class="text-sm font-medium">Raciocínio</Label>
      {@render reasoningSelect('h-9 w-48')}
      <p class="text-muted-foreground w-full text-xs">
        Com raciocínio, o modelo pensa antes de responder: análises mais cuidadosas, porém mais
        lentas e caras. A cadeia de raciocínio aparece na revisão.
      </p>
    </div>
  </div>
{:else}
  <div class="flex min-w-0 flex-wrap items-center gap-2">
    <Select.Root type="single" value={value.model} {disabled} onValueChange={setModel}>
      <Select.Trigger
        {id}
        size="sm"
        aria-label={ariaLabel}
        class={cn('bg-card text-foreground min-w-[150px] text-xs font-medium', className)}
      >
        <span class="truncate">{selectedModel.shortLabel}</span>
      </Select.Trigger>
      <Select.Content>
        {#each MODEL_OPTIONS as option (option.value)}
          <Select.Item value={option.value} label={option.shortLabel} class="text-xs">
            {option.shortLabel}
          </Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
    {@render reasoningSelect(className)}
  </div>
{/if}
