<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    /** Context for the step: model choice, status, counts. */
    start?: Snippet;
    /** The step's actions, primary last. */
    end?: Snippet;
    label?: string;
  }

  let { start, end, label = 'Ações da etapa' }: Props = $props();
</script>

<!-- Every step ends with this bar so its next action is always aligned with the panels above. -->
<div
  role="region"
  aria-label={label}
  class="border-border bg-card/95 supports-backdrop-filter:bg-card/85 sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-xl border px-5 py-3 backdrop-blur sm:px-6"
>
  <div class="text-muted-foreground flex min-w-0 flex-wrap items-center gap-2 text-xs">
    {@render start?.()}
  </div>
  <div class="ml-auto flex flex-wrap items-center justify-end gap-2">
    {@render end?.()}
  </div>
</div>
