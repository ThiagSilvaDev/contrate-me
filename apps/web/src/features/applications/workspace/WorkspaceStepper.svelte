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
</script>

<!--
  Connected horizontal stepper (Carbon / Untitled UI pattern): a marker per step joined by a line,
  no box around it. Completed and unlocked steps stay clickable because the flow is not a strict
  wizard: the user goes back to the diagnosis or the review at any time.
-->
<nav aria-label="Etapas da candidatura">
  {#if current}
    <p class="text-muted-foreground mb-2 text-xs sm:hidden">
      Etapa {current.number} de {steps.length} ·
      <span class="text-foreground font-semibold">{current.label}</span>
      · <span class={current.state === 'attention' ? 'text-warning' : ''}>{current.caption}</span>
    </p>
  {/if}
  <ol class="flex items-start">
    {#each steps as step, index (step.id)}
      {@const active = currentStep === step.id}
      {@const attention = step.state === 'attention'}
      {@const done = step.state === 'done'}
      {@const last = index === steps.length - 1}
      <li class={['flex min-w-0 items-start', !last && 'flex-1']}>
        <button
          type="button"
          disabled={!step.enabled || disabled}
          onclick={() => onSelectStep(step.id)}
          aria-current={active ? 'step' : undefined}
          aria-label={`Etapa ${step.number}: ${step.label}. ${step.enabled ? step.caption : (step.lockedReason ?? step.caption)}`}
          title={step.enabled ? undefined : step.lockedReason}
          class="group flex min-w-0 shrink-0 items-start gap-2.5 rounded-lg text-left disabled:cursor-not-allowed sm:max-w-[13rem]"
        >
          <span
            aria-hidden="true"
            class={[
              'grid size-7 shrink-0 place-items-center rounded-full border-[1.5px] text-xs font-semibold tabular-nums transition-colors duration-150',
              attention
                ? 'border-warning bg-warning/10 text-warning'
                : active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : done
                    ? 'border-primary text-primary group-hover:bg-primary/10'
                    : step.enabled
                      ? 'border-border text-muted-foreground group-hover:border-muted-foreground'
                      : 'border-border text-muted-foreground/60'
            ]}
          >
            {#if attention}
              <CircleAlert class="size-3.5" />
            {:else if done && !active}
              <Check class="size-3.5" strokeWidth={2.75} />
            {:else}
              {step.number}
            {/if}
          </span>
          <span class="hidden min-w-0 pt-0.5 sm:block">
            <span
              class={[
                'block truncate text-sm leading-5',
                active
                  ? 'text-foreground font-semibold'
                  : step.enabled
                    ? 'text-foreground/80 group-hover:text-foreground font-medium'
                    : 'text-muted-foreground font-medium'
              ]}
            >
              {step.label}
            </span>
            <span
              class={[
                'block truncate text-xs leading-4',
                attention ? 'text-warning font-medium' : 'text-muted-foreground'
              ]}
            >
              {step.caption}
            </span>
          </span>
        </button>
        {#if !last}
          <!-- The connector fills once the step before it is finished. -->
          <span
            aria-hidden="true"
            class={['mx-2 mt-3.5 h-px min-w-4 flex-1 sm:mx-3', done ? 'bg-primary' : 'bg-border']}
          ></span>
        {/if}
      </li>
    {/each}
  </ol>
</nav>
