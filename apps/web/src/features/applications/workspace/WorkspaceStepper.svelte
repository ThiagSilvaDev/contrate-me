<script lang="ts">
  import { Check, CircleAlert } from '@lucide/svelte';
  import type { StepItem, WorkspaceStep } from './workspace-steps.js';

  interface Props {
    steps: StepItem[];
    currentStep: WorkspaceStep;
    /** Blocks navigation while the AI or a save is changing the application. */
    disabled: boolean;
    onSelectStep: (step: WorkspaceStep) => void;
  }

  let { steps, currentStep, disabled, onSelectStep }: Props = $props();

  const current = $derived(steps.find(({ id }) => id === currentStep));

  function barClass(step: StepItem, active: boolean): string {
    if (step.state === 'attention') return 'bg-warning';
    if (step.state === 'done') return 'bg-primary';
    if (active) return 'bg-primary/45';
    return step.enabled ? 'bg-border' : 'bg-border/60';
  }
</script>

<!--
  Progress segments: four equal columns, each topped by a bar that fills as the step is
  finished (accent), turns yellow when it needs the user (unsaved review, stale files) and
  stays grey until then. The bars read as one progress bar for the whole application; the
  label and one-line status under each bar keep the state visible without opening a step.

  Built as a nav of buttons rather than shadcn Tabs: Tabs needs each step wrapped in a tab
  panel, but the review and output steps must stay mounted while hidden, and these are
  workflow steps (aria-current="step"), not tab panels.
-->
<nav aria-label="Etapas da candidatura">
  <ol class="grid grid-cols-4 gap-1.5 sm:gap-2">
    {#each steps as step (step.id)}
      {@const active = currentStep === step.id}
      {@const attention = step.state === 'attention'}
      {@const done = step.state === 'done'}
      {@const status = step.enabled ? step.caption : (step.lockedReason ?? step.caption)}
      <li class="min-w-0">
        <button
          type="button"
          data-step={step.id}
          disabled={!step.enabled || disabled}
          onclick={() => onSelectStep(step.id)}
          aria-current={active ? 'step' : undefined}
          aria-label={`Etapa ${step.number}: ${step.label}. ${status}`}
          title={status}
          class={[
            'group focus-visible:ring-ring/50 flex w-full min-w-0 flex-col gap-1.5 rounded-lg px-1.5 pt-1.5 pb-2 text-left transition-colors outline-none focus-visible:ring-2 disabled:cursor-not-allowed sm:px-2.5 sm:pt-2',
            active ? 'bg-primary/8' : step.enabled && 'hover:bg-muted/70'
          ]}
        >
          <span
            aria-hidden="true"
            class={['h-1 w-full rounded-full transition-colors', barClass(step, active)]}
          ></span>

          <span class="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" class="hidden size-4 shrink-0 place-items-center sm:grid">
              {#if attention}
                <CircleAlert class="text-warning size-3.5" />
              {:else if done}
                <Check class="text-primary size-3.5" strokeWidth={2.75} />
              {:else}
                <span
                  class={[
                    'grid size-4 place-items-center rounded-full text-[10px] leading-none font-semibold tabular-nums',
                    active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                  ]}
                >
                  {step.number}
                </span>
              {/if}
            </span>
            <span
              class={[
                'truncate text-xs leading-5 sm:text-sm',
                active
                  ? 'text-foreground font-semibold'
                  : step.enabled
                    ? 'text-foreground/75 group-hover:text-foreground font-medium'
                    : 'text-muted-foreground/70 font-medium'
              ]}
            >
              {step.label}
            </span>
          </span>

          <span
            aria-hidden="true"
            class={[
              'hidden truncate text-xs leading-4 sm:block',
              attention ? 'text-warning font-medium' : 'text-muted-foreground'
            ]}
          >
            {step.caption}
          </span>
        </button>
      </li>
    {/each}
  </ol>

  {#if current}
    <!-- Phones have no room for every status line: show the current step's under the bars. -->
    <p aria-hidden="true" class="text-muted-foreground mt-1 px-1.5 text-xs sm:hidden">
      Etapa {current.number} de {steps.length} ·
      <span class={current.state === 'attention' ? 'text-warning font-medium' : ''}
        >{current.caption}</span
      >
    </p>
  {/if}
</nav>
