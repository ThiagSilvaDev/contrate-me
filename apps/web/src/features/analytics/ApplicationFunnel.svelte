<script lang="ts">
  import type { ApplicationSummary } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import { router } from '$lib/router.svelte.js';
  import { funnelStages } from './application-activity.js';

  let { items }: { items: ApplicationSummary[] } = $props();

  const stages = $derived(funnelStages(items));

  const STAGE_STYLES = [
    {
      surface: 'bg-muted/65 border-border/80',
      value: 'text-foreground',
      bar: '[&>[data-slot=progress-indicator]]:bg-muted-foreground/75'
    },
    {
      surface: 'bg-primary/[0.06] border-primary/20',
      value: 'text-primary',
      bar: '[&>[data-slot=progress-indicator]]:bg-primary'
    },
    {
      surface: 'bg-info/[0.06] border-info/20',
      value: 'text-info',
      bar: '[&>[data-slot=progress-indicator]]:bg-info'
    },
    {
      surface: 'bg-primary/[0.08] border-primary/25',
      value: 'text-primary',
      bar: '[&>[data-slot=progress-indicator]]:bg-primary'
    },
    {
      surface: 'bg-success/[0.08] border-success/25',
      value: 'text-success',
      bar: '[&>[data-slot=progress-indicator]]:bg-success'
    },
    {
      surface: 'bg-highlight/[0.08] border-highlight/25',
      value: 'text-highlight',
      bar: '[&>[data-slot=progress-indicator]]:bg-highlight'
    }
  ] as const;
</script>

<Card.Root class="col-span-full min-w-0 shadow-xs">
  <Card.Header class="flex flex-wrap items-center justify-between gap-2">
    <div>
      <h2 class="font-display text-base font-bold tracking-[-0.015em]">Funil de candidaturas</h2>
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
      {#each stages as stage, index (stage.label)}
        {@const style = STAGE_STYLES[index] ?? STAGE_STYLES[0]}
        <li
          class={[
            'rounded-xl border p-3.5 odd:last:col-span-full @2xl:odd:last:col-span-1',
            style.surface
          ]}
        >
          <p class="text-muted-foreground text-xs font-medium">{stage.label}</p>
          <p class="my-1.5 flex items-baseline gap-2">
            <span class={['font-display text-2xl font-bold tabular-nums', style.value]}>
              {stage.count}
            </span>
            {#if stage.conversion !== null}
              <span class="text-muted-foreground text-xs font-medium tabular-nums">
                {stage.conversion}%<span class="sr-only"> da etapa anterior</span>
              </span>
            {/if}
          </p>
          <Progress
            value={stage.share * 100}
            class={['bg-background/70 h-2', style.bar]}
            aria-hidden="true"
          />
        </li>
      {/each}
    </ol>
  </Card.Content>
</Card.Root>
