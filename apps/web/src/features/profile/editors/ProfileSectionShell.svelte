<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Pencil, Plus } from '@lucide/svelte';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import type { ProfileSectionId } from '../state/sections.js';

  interface Props {
    id: ProfileSectionId;
    title: string;
    subtitle: string;
    count?: number;
    addLabel?: string;
    onAdd?: () => void;
    editLabel?: string;
    onEdit?: () => void;
    isEmpty?: boolean;
    emptyTitle?: string;
    emptyDescription?: string;
    children: Snippet;
  }

  let {
    id,
    title,
    subtitle,
    count,
    addLabel,
    onAdd,
    editLabel = 'Editar seção',
    onEdit,
    isEmpty = false,
    emptyTitle,
    emptyDescription,
    children
  }: Props = $props();
</script>

<div {id} role="tabpanel" aria-labelledby={`${id}-tab`} class="panel">
  <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
    <div class="min-w-0 flex-1 basis-52">
      <div class="flex items-center gap-2">
        <h2 class="section-title">{title}</h2>
        {#if count !== undefined}
          <Badge variant="secondary" class="text-xs font-semibold">
            {count}
          </Badge>
        {/if}
      </div>
      <p class="text-muted-foreground text-xs">{subtitle}</p>
    </div>

    {#if (addLabel && onAdd) || onEdit}
      <div class="flex items-center gap-2">
        {#if addLabel && onAdd}
          <Button size="sm" onclick={onAdd}>
            <Plus aria-hidden="true" />
            {addLabel}
          </Button>
        {/if}
        {#if onEdit}
          <Button variant="outline" size="sm" onclick={onEdit} aria-label={editLabel}>
            <Pencil aria-hidden="true" />
            Editar
          </Button>
        {/if}
      </div>
    {/if}
  </div>

  <div id={`${id}-content`} class="border-border space-y-4 border-t p-4 sm:p-6">
    {#if isEmpty && emptyTitle}
      <div class="border-border bg-muted/40 rounded-xl border border-dashed p-8 text-center">
        <p class="text-foreground text-sm font-medium">{emptyTitle}</p>
        {#if emptyDescription}
          <p class="text-muted-foreground mt-1 text-xs">{emptyDescription}</p>
        {/if}
        {#if addLabel && onAdd}
          <Button variant="outline" size="sm" onclick={onAdd} class="mt-4">
            <Plus aria-hidden="true" />
            {addLabel}
          </Button>
        {/if}
      </div>
    {/if}

    {@render children()}
  </div>
</div>
