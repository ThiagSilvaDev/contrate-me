<script lang="ts">
  import { getMatchPresentation } from './presentation.js';

  let { score }: { score: number | null } = $props();

  const match = $derived(score === null ? null : getMatchPresentation(score));
</script>

{#if score !== null && match}
  <!-- The number is always readable; the bar only helps comparing rows at a glance. -->
  <div
    class="flex items-center gap-2"
    role="img"
    aria-label={`Aderência de ${score}%: ${match.label}`}
    title={match.label}
  >
    <span class="text-foreground w-10 text-sm font-semibold tabular-nums">{score}%</span>
    <span class="bg-muted h-1.5 w-14 overflow-hidden rounded-full">
      <span class={['block h-full rounded-full', match.tone.bar]} style:width={`${score}%`}></span>
    </span>
  </div>
{:else}
  <span class="text-muted-foreground text-xs">
    <span class="sr-only">Aderência:</span> não calculada
  </span>
{/if}
