<script lang="ts">
  import IconButton from '$lib/components/composed/IconButton.svelte';
  import type { Snippet } from 'svelte';
  import { Pencil, Trash } from '@lucide/svelte';

  interface Props {
    title: string;
    subtitle?: string;
    /** Item noun used in action labels, e.g. "experiência". */
    noun: string;
    onEdit: () => void;
    onDelete: () => void;
    meta?: Snippet;
    children?: Snippet;
  }

  let { title, subtitle, noun, onEdit, onDelete, meta, children }: Props = $props();
</script>

<li class="flex min-w-0 flex-col gap-3 py-5 first:pt-0 last:pb-0">
  <div class="flex items-start justify-between gap-2">
    <div class="min-w-0 space-y-0.5">
      <h4 class="text-foreground text-sm font-semibold wrap-break-word">{title}</h4>
      {#if subtitle}
        <p class="text-muted-foreground text-xs wrap-break-word">{subtitle}</p>
      {/if}
      {#if meta}
        <div class="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs">
          {@render meta()}
        </div>
      {/if}
    </div>
    <div class="-mt-1 -mr-1 flex shrink-0 items-center">
      <IconButton
        variant="ghost"
        size="icon-sm"
        class="text-muted-foreground hover:text-primary"
        onclick={onEdit}
        aria-label={`Editar ${noun} ${title}`}
        label={`Editar ${noun}`}
      >
        <Pencil aria-hidden="true" />
      </IconButton>
      <IconButton
        variant="ghost"
        size="icon-sm"
        class="text-muted-foreground hover:bg-danger/10 hover:text-danger dark:hover:bg-danger/10"
        onclick={onDelete}
        aria-label={`Remover ${noun} ${title}`}
        label={`Remover ${noun}`}
      >
        <Trash aria-hidden="true" />
      </IconButton>
    </div>
  </div>

  {#if children}
    {@render children()}
  {/if}
</li>
