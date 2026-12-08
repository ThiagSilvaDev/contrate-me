<script lang="ts">
  import type { DeepSeekModel } from '@contrate-me/shared';
  import * as RadioGroup from '$lib/components/ui/radio-group/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import { cn } from '$lib/utils.js';

  interface ModelOption {
    value: DeepSeekModel;
    shortLabel: string;
    description: string;
  }

  const MODEL_OPTIONS: readonly ModelOption[] = [
    {
      value: 'deepseek-chat',
      shortLabel: 'deepseek-chat · Rápido',
      description:
        'Rápido, econômico e otimizado para JSON estruturado. Recomendado para o dia a dia.'
    },
    {
      value: 'deepseek-reasoner',
      shortLabel: 'deepseek-reasoner · Raciocínio profundo',
      description:
        'Raciocínio profundo para análises de aderência complexas (exibe cadeia de raciocínio na revisão).'
    }
  ];

  interface Props {
    variant?: 'select' | 'cards';
    value: DeepSeekModel;
    onchange: (model: DeepSeekModel) => void;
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

  const selectedOption = $derived(
    MODEL_OPTIONS.find((opt) => opt.value === value) ?? MODEL_OPTIONS[0]
  );
</script>

{#if variant === 'cards'}
  <RadioGroup.Root
    {value}
    {name}
    {disabled}
    onValueChange={(next) => {
      if (next) onchange(next as DeepSeekModel);
    }}
    aria-label={ariaLabel || 'Modelo DeepSeek'}
    class={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', className)}
  >
    {#each MODEL_OPTIONS as option (option.value)}
      <label
        for={`${name}-${option.value}`}
        class={cn(
          'cursor-pointer rounded-xl border p-4 transition',
          value === option.value
            ? 'border-primary bg-primary/5 dark:bg-primary/15'
            : 'border-border bg-card hover:border-muted-foreground/40',
          disabled && 'opacity-60'
        )}
      >
        <div class="flex items-center justify-between">
          <span class="text-foreground font-mono text-sm font-semibold">
            {option.value}
          </span>
          <RadioGroup.Item id={`${name}-${option.value}`} value={option.value} />
        </div>
        <p class="text-muted-foreground mt-1.5 text-xs">{option.description}</p>
      </label>
    {/each}
  </RadioGroup.Root>
{:else}
  <Select.Root
    type="single"
    {value}
    {disabled}
    onValueChange={(next) => {
      if (next) onchange(next as DeepSeekModel);
    }}
  >
    <Select.Trigger
      {id}
      size="sm"
      aria-label={ariaLabel}
      class={cn('bg-card text-foreground min-w-[200px] text-xs font-medium', className)}
    >
      <span class="truncate">{selectedOption.shortLabel}</span>
    </Select.Trigger>
    <Select.Content>
      {#each MODEL_OPTIONS as option (option.value)}
        <Select.Item value={option.value} label={option.shortLabel} class="text-xs">
          {option.shortLabel}
        </Select.Item>
      {/each}
    </Select.Content>
  </Select.Root>
{/if}
