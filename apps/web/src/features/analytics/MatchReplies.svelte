<script lang="ts">
  import type { MatchTier, Rate } from '@vitfolio/shared';
  import HelpTip from '$lib/components/composed/HelpTip.svelte';
  import * as Card from '$lib/components/ui/card/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import { getMatchTierPresentation } from '../applications/presentation.js';
  import { METRIC_HELP, rateText } from './metrics-presentation.js';

  let { tiers }: { tiers: { tier: MatchTier; replies: Rate }[] } = $props();

  const isEmpty = $derived(tiers.every(({ replies }) => replies.total === 0));
</script>

<Card.Root class="min-w-0">
  <Card.Header>
    <div class="flex items-center gap-1">
      <h3 class="section-title">Respostas por aderência</h3>
      <HelpTip label="Respostas por aderência" text={METRIC_HELP.matchTiers} />
    </div>
    <p class="text-muted-foreground text-xs">
      Quantas candidaturas enviadas de cada faixa tiveram resposta
    </p>
  </Card.Header>
  <Card.Content>
    {#if isEmpty}
      <p class="text-muted-foreground text-sm">
        Aparece quando você registrar o envio de vagas com diagnóstico.
      </p>
    {:else}
      <ul class="space-y-3">
        {#each tiers as { tier, replies } (tier)}
          {@const { label, range } = getMatchTierPresentation(tier)}
          <li>
            <div class="flex items-baseline justify-between gap-2 text-sm">
              <span>
                {label} <span class="text-muted-foreground text-xs">{range}</span>
              </span>
              <span class="shrink-0 text-xs font-semibold tabular-nums">
                {replies.total ? rateText(replies) : 'Nenhuma enviada'}
              </span>
            </div>
            {#if replies.percent !== null}
              <Progress value={replies.percent} class="mt-1.5 h-1.5" aria-hidden="true" />
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </Card.Content>
</Card.Root>
