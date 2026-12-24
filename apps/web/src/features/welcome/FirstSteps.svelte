<script lang="ts">
  import { ArrowRight, Check } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { router } from '$lib/router.svelte.js';
  import type { FirstStep } from './first-steps.js';

  interface Props {
    steps: FirstStep[];
    onDismiss: () => void;
  }

  let { steps, onDismiss }: Props = $props();

  const doneCount = $derived(steps.filter(({ done }) => done).length);
  const nextStep = $derived(steps.findIndex(({ done }) => !done));
</script>

<section aria-labelledby="first-steps" class="panel p-5">
  <div class="flex items-center justify-between gap-3">
    <div class="flex min-w-0 flex-wrap items-baseline gap-x-3">
      <h2 id="first-steps" class="section-title">Primeiros passos</h2>
      <p class="text-muted-foreground text-xs tabular-nums">
        {doneCount} de {steps.length} concluídos
      </p>
    </div>
    <Button variant="ghost" size="sm" class="text-muted-foreground -mr-2" onclick={onDismiss}>
      Dispensar <span class="sr-only">os primeiros passos</span>
    </Button>
  </div>
  <ol class="mt-2">
    {#each steps as step, index (step.label)}
      {@const current = index === nextStep}
      <li class="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 py-1">
        <span
          class={[
            'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums',
            step.done ? 'bg-success/12 text-success' : 'bg-muted text-muted-foreground'
          ]}
          aria-hidden="true"
        >
          {#if step.done}<Check class="size-3.5" />{:else}{index + 1}{/if}
        </span>
        <div class="min-w-0 flex-1 basis-24">
          <p
            class={['text-sm', current ? 'text-foreground font-semibold' : 'text-muted-foreground']}
          >
            {step.label}
            {#if step.done}<span class="sr-only">(concluído)</span>{/if}
          </p>
          {#if current && step.note}
            <p class="text-muted-foreground mt-0.5 text-xs text-pretty">{step.note}</p>
          {/if}
        </div>
        {#if current && step.path}
          {@const path = step.path}
          <!-- With a note there is no room beside the text on a phone: it goes under it. -->
          <Button
            size="sm"
            class={step.note && 'max-sm:ml-9'}
            onclick={() => void router.navigate(path)}
          >
            {step.action}<span class="sr-only">: {step.label}</span>
            <ArrowRight aria-hidden="true" />
          </Button>
        {/if}
      </li>
    {/each}
  </ol>
</section>
