<script lang="ts">
  import { BarChart } from 'layerchart';
  import { weeklyActivity, type ApplicationSummary } from '@vitfolio/shared';
  import * as Card from '$lib/components/ui/card/index.js';
  import * as Chart from '$lib/components/ui/chart/index.js';
  import { formatDayMonth, formatDayShortMonth } from '$lib/format.js';

  let { items }: { items: readonly ApplicationSummary[] } = $props();

  const weeks = $derived(weeklyActivity(items, new Date()));
  /** Clean y-axis: four equal whole-number steps, so ticks never show fractions. */
  const weeklyAxis = $derived.by(() => {
    const max = Math.max(0, ...weeks.flatMap(({ count, submitted }) => [count, submitted]));
    const step = Math.max(1, Math.ceil(max / 4));
    return { top: step * 4, ticks: [0, 1, 2, 3, 4].map((n) => n * step) };
  });
  function weekRange(start: Date) {
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    return `${formatDayShortMonth(start)} – ${formatDayShortMonth(end)}`;
  }

  const weeklyChartConfig = {
    count: { label: 'Adicionadas', color: 'color-mix(in oklab, var(--primary) 40%, transparent)' },
    submitted: { label: 'Enviadas', color: 'var(--primary)' }
  } satisfies Chart.ChartConfig;
  /** One row per week; `label` is the x category and `range` feeds the tooltip header. */
  const weeklyChartData = $derived(
    weeks.map((week, index) => ({
      label: index === weeks.length - 1 ? 'Atual' : formatDayMonth(week.start),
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

  const weeklyTotals = $derived(
    weeks.reduce(
      (totals, week) => ({
        count: totals.count + week.count,
        submitted: totals.submitted + week.submitted
      }),
      { count: 0, submitted: 0 }
    )
  );
</script>

<Card.Root class="min-w-0">
  <Card.Header>
    <h3 class="section-title">Atividade semanal</h3>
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
