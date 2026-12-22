<script lang="ts">
  import { Progress } from '$lib/components/ui/progress/index.js';
  import { budgetProgress, formatBudgetInput, formatMicrosUsd } from './usage-format.js';

  interface Props {
    spentMicros: number;
    limitUsd: number;
    label: string;
  }

  let { spentMicros, limitUsd, label }: Props = $props();

  const progress = $derived(budgetProgress(spentMicros, limitUsd));
</script>

<div class="space-y-1.5">
  <div class="text-muted-foreground flex items-center justify-between text-xs tabular-nums">
    <span>{formatMicrosUsd(spentMicros)} usados</span>
    <span>Limite: US$ {formatBudgetInput(limitUsd)}</span>
  </div>
  <Progress
    value={progress.percent}
    max={100}
    class={progress.level === 'exceeded'
      ? '[&>div]:bg-danger'
      : progress.level === 'warning'
        ? '[&>div]:bg-warning'
        : ''}
    aria-label={label}
  />
</div>
