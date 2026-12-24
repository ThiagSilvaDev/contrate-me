<script lang="ts">
  import { TriangleAlert } from '@lucide/svelte';

  interface Props {
    id: string;
    error?: string;
    warning?: string;
  }

  let { id, error, warning }: Props = $props();
</script>

{#if error || warning}
  <div {id} class="space-y-0.5 text-xs">
    {#if error}<p class="text-danger">{error}</p>{/if}
    {#if warning}
      <p class="text-warning flex items-start gap-1">
        <TriangleAlert class="mt-0.5 size-3 shrink-0" aria-hidden="true" />
        <span class="wrap-anywhere">{warning}</span>
      </p>
    {/if}
  </div>
{/if}
