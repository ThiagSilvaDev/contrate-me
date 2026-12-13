<script lang="ts">
  import { TriangleAlert } from '@lucide/svelte';
  import type { WritingLintWarning } from '@contrate-me/shared';

  /** Non-blocking writing hints shown under a reviewed text. */
  interface Props {
    warnings: WritingLintWarning[];
  }

  let { warnings }: Props = $props();
</script>

{#if warnings.length}
  <ul class="text-warning/90 mt-1 space-y-0.5 text-xs" aria-label="Sugestões de escrita">
    {#each warnings as warning, index (`${warning.code}-${index}`)}
      <li class="flex items-start gap-1.5">
        <TriangleAlert class="mt-0.5 size-3 shrink-0" aria-hidden="true" />
        <span>{warning.message}</span>
      </li>
    {/each}
  </ul>
{/if}
