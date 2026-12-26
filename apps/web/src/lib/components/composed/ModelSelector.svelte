<script lang="ts">
  import {
    AI_MODELS,
    MODEL_INFO,
    type ModelChoice,
    type ModelOption,
    type ReasoningEffort
  } from '@vitfolio/shared';
  import { Label } from '$lib/components/ui/label/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import { cn } from '$lib/utils.js';

  /**
   * Picks the model and its thinking level together, so only pairs the model
   * offers can be chosen. `cards` is the labeled settings form, `select` the
   * compact inline picker.
   */
  const REASONING_LABELS: Readonly<Record<ReasoningEffort, string>> = {
    off: 'Sem raciocínio',
    low: 'Raciocínio baixo',
    medium: 'Raciocínio médio',
    high: 'Raciocínio alto',
    max: 'Raciocínio máximo'
  };

  const optionValue = (model: ModelOption, reasoning: ReasoningEffort) => `${model}:${reasoning}`;

  const GROUPS = AI_MODELS.map((model) => ({
    model,
    label: MODEL_INFO[model].label,
    options: MODEL_INFO[model].reasoning.map((reasoning) => ({
      value: optionValue(model, reasoning),
      label: REASONING_LABELS[reasoning],
      choice: { model, reasoning } satisfies ModelChoice
    }))
  }));
  const AUTO = {
    value: optionValue('auto', 'off'),
    label: 'Automático',
    choice: { model: 'auto', reasoning: 'off' } satisfies ModelChoice
  };
  const OPTIONS = [AUTO, ...GROUPS.flatMap(({ options }) => options)];

  interface Props {
    variant?: 'select' | 'cards';
    value: ModelChoice;
    onchange: (choice: ModelChoice) => void;
    disabled?: boolean;
    id?: string;
    name?: string;
    ariaLabel?: string;
    /** Shown before the choice where nothing near it says what it is about. */
    prefix?: string;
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
    prefix = '',
    class: className = ''
  }: Props = $props();

  const selectedLabel = $derived(
    value.model === 'auto'
      ? AUTO.label
      : `${MODEL_INFO[value.model].label} · ${REASONING_LABELS[value.reasoning]}`
  );
  const selectId = $derived(id ?? `${name}-choice`);

  function choose(next: string) {
    const option = OPTIONS.find((opt) => opt.value === next);
    if (option) onchange(option.choice);
  }
</script>

{#snippet modelSelect(triggerClass: string)}
  <Select.Root
    type="single"
    value={optionValue(value.model, value.reasoning)}
    {disabled}
    onValueChange={choose}
  >
    <Select.Trigger
      id={selectId}
      size="sm"
      aria-label={`${ariaLabel ?? 'Modelo e raciocínio'}: ${selectedLabel}`}
      class={cn('bg-card text-foreground min-w-[150px] text-xs font-medium', triggerClass)}
    >
      <span class="truncate">{prefix}{selectedLabel}</span>
    </Select.Trigger>
    <Select.Content>
      <Select.Item value={AUTO.value} label={AUTO.label} class="text-xs">{AUTO.label}</Select.Item>
      {#each GROUPS as group (group.model)}
        <Select.Group>
          <Select.GroupHeading>{group.label}</Select.GroupHeading>
          {#each group.options as option (option.value)}
            <Select.Item
              value={option.value}
              label={`${group.label} · ${option.label}`}
              class="text-xs"
            >
              {option.label}
            </Select.Item>
          {/each}
        </Select.Group>
      {/each}
    </Select.Content>
  </Select.Root>
{/snippet}

{#if variant === 'cards'}
  <div class={cn('space-y-2', className)}>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Label for={selectId} class="text-sm font-medium">Modelo</Label>
      {@render modelSelect('h-9 w-72 max-w-full')}
    </div>
    <p class="text-muted-foreground text-xs">
      Automático usa o GPT-6.2 Sol no diagnóstico e na proposta do currículo e o DeepSeek Flash no
      resto, por isso precisa das duas chaves. Nos demais, cada modelo usa a chave do seu provedor.
      Com mais raciocínio, o modelo pensa antes de responder: respostas mais cuidadosas, porém mais
      lentas e caras.
    </p>
  </div>
{:else}
  {@render modelSelect(className)}
{/if}
