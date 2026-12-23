<script lang="ts">
  import type { ApplicationSummary } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import { router } from '$lib/router.svelte.js';
  import { funnelStages } from './application-activity.js';

  let { items }: { items: ApplicationSummary[] } = $props();

  const stages = $derived(funnelStages(items));
</script>

<Card.Root class="col-span-full min-w-0">
  <Card.Header class="flex flex-wrap items-center justify-between gap-2">
    <div>
      <h2 class="section-title">Funil de candidaturas</h2>
      <p class="text-muted-foreground text-xs">
        Percentual de conversão em relação à etapa anterior.
      </p>
    </div>
    <Button variant="outline" size="sm" onclick={() => router.navigate('/applications')}>
      Acompanhar candidaturas
    </Button>
  </Card.Header>
  <Card.Content>
    <ol class="grid grid-cols-2 gap-3 @2xl:grid-cols-6">
      {#each stages as stage (stage.label)}
        <li
          class="border-border rounded-lg border p-3.5 odd:last:col-span-full @2xl:odd:last:col-span-1"
        >
          <p class="text-muted-foreground text-xs font-medium">{stage.label}</p>
          <p class="my-1.5 flex items-baseline gap-2">
            <span class="font-display text-foreground text-2xl font-bold">
              {stage.count}
            </span>
            {#if stage.conversion !== null}
              <span class="text-muted-foreground text-xs font-medium tabular-nums">
                {stage.conversion}%<span class="sr-only"> da etapa anterior</span>
              </span>
            {/if}
          </p>
          <!-- One measure, one color: only the length changes from stage to stage. -->
          <Progress value={stage.share * 100} class="bg-muted h-2" aria-hidden="true" />
        </li>
      {/each}
    </ol>
  </Card.Content>
</Card.Root>
