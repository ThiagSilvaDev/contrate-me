<script lang="ts">
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import { ChevronDown, ChevronUp, RefreshCw } from '@lucide/svelte';
  import type { GenerateProgressEvent } from '@contrate-me/shared';

  interface Props {
    generating: boolean;
    progressEvents: GenerateProgressEvent[];
  }

  let { generating, progressEvents }: Props = $props();

  let showPipelineLog = $state(true);

  $effect(() => {
    if (generating) {
      showPipelineLog = true;
    }
  });
</script>

{#if generating || progressEvents.length > 0}
  <Collapsible.Root
    bind:open={showPipelineLog}
    class="border-primary/25 bg-primary/10 rounded-2xl border p-4"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="text-primary text-xs font-semibold tracking-wide uppercase">
        Pipeline de Geração
      </span>
      <div class="flex items-center gap-2">
        {#if generating}
          <span class="text-primary inline-flex items-center gap-1.5 text-xs font-medium">
            <RefreshCw class="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Executando...
          </span>
        {:else}
          <Collapsible.Trigger
            class="text-primary hover:text-primary inline-flex items-center gap-1 text-xs font-medium"
          >
            {showPipelineLog ? 'Ocultar etapas' : `Ver etapas (${progressEvents.length})`}
            {#if showPipelineLog}
              <ChevronUp class="h-3.5 w-3.5" aria-hidden="true" />
            {:else}
              <ChevronDown class="h-3.5 w-3.5" aria-hidden="true" />
            {/if}
          </Collapsible.Trigger>
        {/if}
      </div>
    </div>
    <Collapsible.Content>
      <div class="mt-2.5 space-y-1.5">
        {#each progressEvents as evt, idx (idx)}
          <div class="text-muted-foreground flex items-center gap-2 text-xs">
            <span
              class="h-2 w-2 shrink-0 rounded-full"
              class:bg-success={evt.stage === 'completed'}
              class:bg-danger={evt.stage === 'error'}
              class:bg-primary={evt.stage === 'preparing' ||
                evt.stage === 'rendering' ||
                evt.stage === 'compiling'}
            ></span>
            <span>{evt.message}</span>
          </div>
        {/each}
      </div>
    </Collapsible.Content>
  </Collapsible.Root>
{/if}
