<script module lang="ts">
  export type WorkspaceStep = 1 | 2 | 3 | 4;
</script>

<script lang="ts">
  import { Check, ChevronRight } from '@lucide/svelte';

  interface StepItem {
    number: WorkspaceStep;
    label: string;
    completed: boolean;
    enabled: boolean;
    title?: string;
  }

  interface Props {
    currentStep: WorkspaceStep;
    disabled: boolean;
    hasJobAnalysis: boolean;
    hasDiagnosis: boolean;
    /** The review has no unsaved or ungenerated changes since the last resume build. */
    reviewUpToDate: boolean;
    isGenerated: boolean;
    canOpenReview: boolean;
    canOpenOutput: boolean;
    onSelectStep: (step: WorkspaceStep) => void;
  }

  let {
    currentStep,
    disabled,
    hasJobAnalysis,
    hasDiagnosis,
    reviewUpToDate,
    isGenerated,
    canOpenReview,
    canOpenOutput,
    onSelectStep
  }: Props = $props();

  const steps = $derived<StepItem[]>([
    {
      number: 1,
      label: 'Vaga',
      completed: hasJobAnalysis,
      enabled: true
    },
    {
      number: 2,
      label: 'Diagnóstico',
      completed: hasDiagnosis,
      enabled: hasJobAnalysis,
      title: hasJobAnalysis
        ? 'Ver como seu perfil atende cada requisito'
        : 'Analise a vaga primeiro'
    },
    {
      number: 3,
      label: 'Revisão',
      completed: reviewUpToDate,
      enabled: canOpenReview,
      title: canOpenReview ? 'Ir para a revisão do conteúdo' : 'Gere a proposta no diagnóstico'
    },
    {
      number: 4,
      label: 'Word & PDF',
      completed: isGenerated,
      enabled: canOpenOutput,
      title: canOpenOutput
        ? 'Ir para a prévia e os downloads'
        : 'Aprove a revisão para gerar os arquivos'
    }
  ]);
</script>

<nav
  aria-label="Etapas da candidatura"
  class="border-border bg-card flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border p-1.5 text-xs shadow-xs"
>
  {#each steps as item, idx (item.number)}
    {@const isActive = currentStep === item.number}
    {#if idx > 0}
      <ChevronRight class="text-muted-foreground h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    {/if}
    <button
      type="button"
      disabled={!item.enabled || disabled}
      onclick={() => onSelectStep(item.number)}
      aria-current={isActive ? 'step' : undefined}
      title={item.title ?? item.label}
      aria-label={item.label}
      class={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-45 ${
        isActive
          ? 'bg-primary text-primary-foreground shadow-xs'
          : `text-muted-foreground ${item.enabled ? 'hover:bg-muted hover:text-foreground' : ''}`
      }`}
    >
      {#if item.completed}
        <span
          class={`flex h-4 w-4 items-center justify-center rounded-full ${
            isActive
              ? 'bg-primary-foreground/20 text-primary-foreground'
              : 'bg-success/15 text-success'
          }`}
        >
          <Check class="h-3 w-3" aria-hidden="true" />
        </span>
      {:else}
        <span
          class={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
            isActive
              ? 'bg-primary-foreground/20 text-primary-foreground'
              : 'bg-muted text-muted-foreground'
          }`}
        >
          {item.number}
        </span>
      {/if}
      <!-- On phones only the current step keeps its label, so the stepper fits one row. -->
      <span class={isActive ? '' : 'hidden sm:inline'}>{item.label}</span>
    </button>
  {/each}
</nav>
