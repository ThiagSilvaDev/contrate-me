<script lang="ts">
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { getMatchPresentation } from '../applications/presentation.js';
  import type { ApplicationAnalytics } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import * as Chart from '$lib/components/ui/chart/index.js';
  import { BarChart } from 'layerchart';
  import * as Tabs from '$lib/components/ui/tabs/index.js';
  import { router } from '$lib/router.svelte.js';
  import { weeklyActivity } from './application-activity.js';

  let { data }: { data: ApplicationAnalytics } = $props();

  const weeks = $derived(weeklyActivity(data.applications));
  /** Clean y-axis: four equal whole-number steps, so ticks never show fractions. */
  const weeklyAxis = $derived.by(() => {
    const max = Math.max(0, ...weeks.flatMap(({ count, submitted }) => [count, submitted]));
    const step = Math.max(1, Math.ceil(max / 4));
    return { top: step * 4, ticks: [0, 1, 2, 3, 4].map((n) => n * step) };
  });
  const dateFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
  const longDateFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
  function weekRange(start: Date) {
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    return `${longDateFormat.format(start)} – ${longDateFormat.format(end)}`;
  }

  const weeklyChartConfig = {
    count: { label: 'Adicionadas', color: 'color-mix(in oklab, var(--primary) 40%, transparent)' },
    submitted: { label: 'Enviadas', color: 'var(--primary)' }
  } satisfies Chart.ChartConfig;
  /** One row per week; `label` is the x category and `range` feeds the tooltip header. */
  const weeklyChartData = $derived(
    weeks.map((week, index) => ({
      label: index === weeks.length - 1 ? 'Atual' : dateFormat.format(week.start),
      range:
        index === weeks.length - 1
          ? `Esta semana · ${weekRange(week.start)}`
          : weekRange(week.start),
      count: week.count,
      submitted: week.submitted
    }))
  );
  const weekRangeByLabel = $derived(
    new Map(weeklyChartData.map(({ label, range }) => [label, range]))
  );

  let showOneOffRequirements = $state(false);
  const hasOneOffRequirements = $derived(data.requirements.some((row) => row.evaluated === 1));
  const requirementGroups = $derived(
    (
      [
        { id: 'missing', title: 'Obrigatórios' },
        { id: 'partial', title: 'Parciais' }
      ] as const
    ).map((group) => ({
      ...group,
      rows: data.requirements
        .filter((row) => row[group.id] > 0 && (showOneOffRequirements || row.evaluated >= 2))
        .sort((a, b) => b[group.id] - a[group.id] || a.label.localeCompare(b.label, 'pt-BR'))
    }))
  );
  let requirementTab = $state<'missing' | 'partial'>('missing');
  const weeklyTotals = $derived(
    weeks.reduce(
      (totals, week) => ({
        count: totals.count + week.count,
        submitted: totals.submitted + week.submitted
      }),
      { count: 0, submitted: 0 }
    )
  );
  const submissionRate = $derived(
    weeklyTotals.count ? Math.round((weeklyTotals.submitted / weeklyTotals.count) * 100) : null
  );

  const seniorities = $derived(
    [...data.seniorities].sort((a, b) => b.average - a.average || b.scored - a.scored)
  );
</script>

<Card.Root class="min-w-0 @2xl:col-span-3 @5xl:col-span-6">
  <Card.Header>
    <h2 class="text-base font-semibold">Requisitos sem evidência suficiente</h2>
    <p class="text-muted-foreground text-xs">
      {showOneOffRequirements
        ? 'Inclui lacunas em requisitos avaliados em uma única vaga.'
        : 'Lacunas em requisitos que aparecem em pelo menos duas vagas.'}
    </p>
  </Card.Header>
  <Card.Content>
    {#if hasOneOffRequirements}
      <label class="text-muted-foreground mb-3 flex w-fit items-center gap-2 text-sm">
        <Checkbox bind:checked={showOneOffRequirements} />
        Incluir requisitos de uma única vaga
      </label>
    {/if}
    <Tabs.Root bind:value={requirementTab}>
      <Tabs.List aria-label="Evidência dos requisitos">
        {#each requirementGroups as group (group.id)}
          <Tabs.Trigger value={group.id}>
            {group.title}
            {#if group.rows.length}
              <span class="text-muted-foreground text-xs tabular-nums">{group.rows.length}</span>
            {/if}
          </Tabs.Trigger>
        {/each}
      </Tabs.List>
      {#each requirementGroups as { id, rows } (id)}
        <Tabs.Content value={id}>
          {#if data.assessedApplications === 0}
            <p class="text-muted-foreground py-2 text-sm">
              Prepare propostas de currículo para avaliar os requisitos.
            </p>
          {:else if rows.length === 0}
            <p class="text-muted-foreground py-2 text-sm">
              {showOneOffRequirements
                ? 'Nenhuma lacuna nesta aba.'
                : 'Nenhuma lacuna recorrente nesta aba.'}
            </p>
          {:else}
            <ul class="divide-border max-h-80 divide-y overflow-y-auto pr-1">
              {#each rows as row (row.label)}
                <li class="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div class="min-w-0 flex-1 basis-40">
                    <p class="text-sm font-medium wrap-break-word">{row.label}</p>
                    <p class="text-muted-foreground text-xs">
                      {row[id]} de {row.evaluated}
                      {row.evaluated === 1 ? 'vaga' : 'vagas'}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onclick={() =>
                      router.navigate(`/profile/evidence/${encodeURIComponent(row.label)}`)}
                  >
                    Adicionar ao perfil
                  </Button>
                </li>
              {/each}
            </ul>
          {/if}
        </Tabs.Content>
      {/each}
    </Tabs.Root>
  </Card.Content>
</Card.Root>

<Card.Root class="min-w-0 @2xl:col-span-3 @5xl:col-span-6">
  <Card.Header>
    <h2 class="text-base font-semibold">Aderência por senioridade</h2>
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
                <strong class={['font-semibold', tone.text]}>{group.average}%</strong>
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

<Card.Root class="min-w-0 @2xl:col-span-3 @5xl:col-span-6">
  <Card.Header>
    <h2 class="text-base font-semibold">Atividade semanal</h2>
    <p class="text-muted-foreground text-xs">Vagas adicionadas e enviadas nas últimas 8 semanas</p>
  </Card.Header>
  <Card.Content class="flex flex-1 flex-col gap-4">
    {#if weeklyTotals.count === 0 && weeklyTotals.submitted === 0}
      <p class="text-muted-foreground m-auto py-6 text-center text-sm">
        Nenhuma vaga adicionada ou enviada nas últimas 8 semanas.
      </p>
    {:else}
      <dl class="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
        <div class="flex items-center gap-2">
          <dt class="text-muted-foreground flex items-center gap-1.5">
            <span class="bg-primary/40 size-2.5 rounded-[3px]" aria-hidden="true"></span>Adicionadas
          </dt>
          <dd class="font-semibold tabular-nums">{weeklyTotals.count}</dd>
        </div>
        <div class="flex items-center gap-2">
          <dt class="text-muted-foreground flex items-center gap-1.5">
            <span class="bg-primary size-2.5 rounded-[3px]" aria-hidden="true"></span>Enviadas
          </dt>
          <dd class="font-semibold tabular-nums">
            {weeklyTotals.submitted}
            {#if submissionRate !== null}
              <span class="text-muted-foreground text-xs font-normal">({submissionRate}%)</span>
            {/if}
          </dd>
        </div>
      </dl>

      <!-- Positioning is pinned here as well so the plot never leaves its box if LayerChart's own
           layered CSS arrives late or not at all (both of its SVG layers must overlap). -->
      <Chart.Container
        config={weeklyChartConfig}
        class="[&_.lc-grid-y-line]:stroke-border! relative aspect-auto min-h-56 w-full flex-1 [&_.lc-layout-svg]:absolute! [&_.lc-layout-svg]:inset-0 [&_.lc-root-container]:absolute! [&_.lc-root-container]:inset-0 [&_.lc-tooltip-context]:absolute! [&_.lc-tooltip-context-container]:absolute!"
        aria-hidden="true"
      >
        <BarChart
          data={weeklyChartData}
          x="label"
          seriesLayout="group"
          bandPadding={0.3}
          groupPadding={0.15}
          yDomain={[0, weeklyAxis.top]}
          yNice={false}
          rule={false}
          labels={{ offset: 4, format: (value: number) => (value ? String(value) : '') }}
          series={[
            { key: 'count', label: 'Adicionadas', color: 'var(--color-count)' },
            { key: 'submitted', label: 'Enviadas', color: 'var(--color-submitted)' }
          ]}
          props={{
            bars: { stroke: 'none', radius: 4, rounded: 'edge', insets: { x: 0 } },
            yAxis: { ticks: weeklyAxis.ticks },
            labels: { class: 'fill-muted-foreground text-[11px] font-medium tabular-nums' }
          }}
        >
          {#snippet tooltip()}
            <Chart.Tooltip
              indicator="line"
              labelFormatter={(label: string) => weekRangeByLabel.get(label) ?? label}
            />
          {/snippet}
        </BarChart>
      </Chart.Container>

      <!-- Text alternative for the chart: one row per week. -->
      <!-- sr-only sits on a wrapper: on the table itself the caption escapes the clipped box. -->
      <div class="sr-only">
        <table>
          <caption>Atividade por semana</caption>
          <thead>
            <tr><th>Semana</th><th>Adicionadas</th><th>Enviadas</th></tr>
          </thead>
          <tbody>
            {#each weeks as week (week.start.getTime())}
              <tr>
                <td>{weekRange(week.start)}</td>
                <td>{week.count}</td>
                <td>{week.submitted}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </Card.Content>
</Card.Root>
