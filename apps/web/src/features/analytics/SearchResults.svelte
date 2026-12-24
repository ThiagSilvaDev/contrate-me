<script lang="ts">
  import type { MetricPeriod, SearchResults } from '@vitfolio/shared';
  import HelpTip from '$lib/components/composed/HelpTip.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import { formatNumber } from '$lib/format.js';
  import { router } from '$lib/router.svelte.js';
  import {
    countText,
    daysText,
    METRIC_HELP,
    percentText,
    rateText,
    trendText
  } from './metrics-presentation.js';

  interface Props {
    results: SearchResults;
    period: MetricPeriod;
    /** Something was sent, even if outside the period. */
    everSent: boolean;
  }

  let { results, period, everSent }: Props = $props();

  interface Stage {
    label: string;
    value: string;
    help: string;
    /** Share of the applications sent, for the bar; null hides it. */
    percent: number | null;
    details: string[];
  }

  const stages: Stage[] = $derived.by(() => {
    const { sent, waiting, replies, interviews, offers, previous } = results;
    const trend = (key: 'replies' | 'interviews') =>
      previous && period ? trendText(results[key], previous[key], period) : null;
    const share = (key: 'replies' | 'interviews') => {
      const percent = percentText(results[key]);
      return percent ? `${percent} das enviadas` : null;
    };
    const lines = (...texts: (string | null)[]) => texts.filter((text) => text !== null);
    return [
      {
        label: 'Enviadas',
        value: formatNumber(sent),
        help: `${METRIC_HELP.sent} Aguardando resposta: ${METRIC_HELP.waiting.toLowerCase()}`,
        percent: null,
        details: lines(
          waiting ? `${formatNumber(waiting)} aguardando resposta` : 'Nenhuma aguardando resposta',
          previous ? `${formatNumber(previous.sent)} no período anterior` : null
        )
      },
      {
        label: 'Respostas',
        value: countText(replies),
        help: METRIC_HELP.replies,
        percent: replies.percent,
        details: lines(share('replies'), trend('replies'))
      },
      {
        label: 'Entrevistas',
        value: countText(interviews),
        help: METRIC_HELP.interviews,
        percent: interviews.percent,
        details: lines(
          share('interviews'),
          replies.count
            ? `Das respostas, ${rateText(results.replyToInterview)} ${interviews.count === 1 ? 'virou' : 'viraram'} entrevista`
            : null,
          trend('interviews')
        )
      },
      {
        label: 'Ofertas',
        value: formatNumber(offers),
        help: METRIC_HELP.offers,
        percent: null,
        details: lines(
          interviews.count
            ? `Das entrevistas, ${rateText(results.interviewToOffer)} ${offers === 1 ? 'virou' : 'viraram'} oferta`
            : null
        )
      }
    ];
  });
</script>

<Card.Root class="min-w-0">
  <Card.Content>
    {#if results.sent === 0}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-muted-foreground min-w-0 flex-1 basis-56 text-sm">
          {everSent
            ? 'Nenhum envio registrado neste período. Escolha um período maior para ver seus resultados.'
            : 'Marque uma candidatura como enviada e acompanhe aqui as respostas, entrevistas e ofertas.'}
        </p>
        {#if !everSent}
          <Button variant="outline" size="sm" onclick={() => router.navigate('/applications')}>
            Ver candidaturas
          </Button>
        {/if}
      </div>
    {:else}
      <dl class="grid grid-cols-1 gap-x-6 gap-y-5 @md:grid-cols-2 @4xl:grid-cols-4">
        {#each stages as stage (stage.label)}
          <div class="min-w-0">
            <dt class="text-muted-foreground flex items-center gap-0.5 text-xs font-medium">
              {stage.label}
              <HelpTip label={stage.label} text={stage.help} />
            </dt>
            <dd>
              <span
                class="font-display text-foreground block text-2xl font-bold tracking-tight tabular-nums"
              >
                {stage.value}
              </span>
              <!-- One measure, one color: only the length changes from stage to stage. -->
              {#if stage.percent !== null}
                <Progress value={stage.percent} class="mt-2 h-1.5" aria-hidden="true" />
              {/if}
              {#each stage.details as detail (detail)}
                <span class="text-muted-foreground mt-1.5 block text-xs text-pretty">{detail}</span>
              {/each}
            </dd>
          </div>
        {/each}
      </dl>

      {#if results.medianReplyDays !== null}
        <p class="border-border mt-5 flex flex-wrap items-center gap-x-1 border-t pt-4 text-sm">
          <span class="text-muted-foreground">Tempo até a primeira resposta registrada:</span>
          <strong class="font-semibold">{daysText(results.medianReplyDays)}</strong>
          <HelpTip label="Tempo até a primeira resposta" text={METRIC_HELP.replyTime} />
        </p>
      {/if}

      {#if results.replies.percent === null}
        <p class="text-muted-foreground mt-4 text-xs">
          Ainda são poucos envios para falar em porcentagem, então mostramos só as contagens.
        </p>
      {:else if results.waiting > 0}
        <p class="text-muted-foreground mt-4 text-xs">
          Quem ainda aguarda resposta pode melhorar estes números.
        </p>
      {/if}
    {/if}
  </Card.Content>
</Card.Root>
