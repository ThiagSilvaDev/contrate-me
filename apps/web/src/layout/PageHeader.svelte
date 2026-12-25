<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    description?: string;
    /** Optional buttons shown on the right (below the title on small screens). */
    actions?: Snippet;
  }

  let { title, description, actions }: Props = $props();
</script>

<header class="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
  <div class="min-w-0 flex-1 basis-80">
    <h1 class="font-display text-foreground text-2xl font-bold tracking-[-0.025em] sm:text-3xl">
      {title}
    </h1>
    {#if description}
      <p class="text-muted-foreground mt-1.5 max-w-2xl text-sm leading-relaxed text-pretty">
        {description}
      </p>
    {/if}
  </div>
  {#if actions}
    <div class="flex max-w-full shrink-0 flex-wrap items-center gap-2">
      {@render actions()}
    </div>
  {/if}
</header>
