<script lang="ts">
  import { Check, Circle, LoaderCircle } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import type { CvImport } from './state/cv-import.svelte.js';

  let { flow }: { flow: CvImport } = $props();

  const stages = $derived(
    flow.fromFile ? (['reading', 'organizing'] as const) : (['organizing'] as const)
  );
  const LABELS = {
    reading: 'Lendo o arquivo…',
    organizing: 'Organizando as informações…'
  } as const;
</script>

<div class="panel space-y-5 p-6">
  <ul class="space-y-3 text-sm">
    {#each stages as stage (stage)}
      {@const current = stage === flow.stage}
      {@const done = stage === 'reading' && !current}
      <li
        class={`flex items-center gap-2.5 ${current ? 'text-foreground font-medium' : 'text-muted-foreground'}`}
        aria-current={current ? 'step' : undefined}
      >
        {#if done}
          <Check class="text-success size-4" aria-hidden="true" />
        {:else if current}
          <LoaderCircle
            class="text-primary size-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        {:else}
          <Circle class="size-4" aria-hidden="true" />
        {/if}
        {LABELS[stage]}
        {#if done}<span class="sr-only">(pronto)</span>{/if}
      </li>
    {/each}
  </ul>
  <p role="status" class="sr-only">{LABELS[flow.stage]}</p>
  <p class="text-muted-foreground text-sm">
    Currículos longos demoram um pouco mais. Nada é salvo antes de você revisar.
  </p>
  <Button variant="outline" onclick={() => flow.cancel()}>Parar</Button>
</div>
