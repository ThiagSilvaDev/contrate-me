<script lang="ts">
  import type { ApplicationAnalytics } from '@vitfolio/shared';
  import * as Card from '$lib/components/ui/card/index.js';
  import { getMatchPresentation } from '../applications/presentation.js';

  let { seniorities: groups }: { seniorities: ApplicationAnalytics['seniorities'] } = $props();

  const seniorities = $derived(
    [...groups].sort((a, b) => b.average - a.average || b.scored - a.scored)
  );
</script>

<Card.Root class="min-w-0">
  <Card.Header>
    <h3 class="section-title">Aderência por senioridade</h3>
    <p class="text-muted-foreground text-xs">Média das vagas avaliadas em cada nível</p>
  </Card.Header>
  <Card.Content>
    {#if seniorities.length}
      <ul class="space-y-3">
        {#each seniorities as group (group.label)}
          {@const tone = getMatchPresentation(group.average).tone}
          <li>
            <div class="mb-1 flex items-baseline justify-between gap-2 text-sm">
              <span class="wrap-break-word">{group.label}</span>
              <span class="text-muted-foreground shrink-0 text-xs tabular-nums">
                <strong class="text-foreground font-semibold">{group.average}%</strong>
                · {group.scored}
                {group.scored === 1 ? 'vaga' : 'vagas'}
              </span>
            </div>
            <div class="bg-muted h-2 overflow-hidden rounded-full" aria-hidden="true">
              <div
                class={['h-full rounded-full', tone.bar]}
                style:width={`${group.average}%`}
              ></div>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="text-muted-foreground text-sm">Nenhuma vaga com pontuação de aderência.</p>
    {/if}
  </Card.Content>
</Card.Root>
