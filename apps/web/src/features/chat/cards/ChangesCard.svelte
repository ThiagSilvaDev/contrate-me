<script lang="ts">
  import { Eye, Lightbulb, Minus, Plus, Undo2 } from '@lucide/svelte';
  import type { ChatCard } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { changeScopeLabel, pluralChanges } from '../chat-model.js';

  interface Props {
    card: Extract<ChatCard, { kind: 'changes' }>;
    busy: boolean;
    onUndo: (checkpointId: string) => void;
    /** Opens the résumé preview and points at the changed item. */
    onShow: (itemIds: string[]) => void;
  }

  let { card, busy, onUndo, onShow }: Props = $props();

  /** A first draft can change dozens of items: the rest waits behind a button. */
  const PREVIEW_COUNT = 3;
  let showAll = $state(false);
  const visible = $derived(showAll ? card.changes : card.changes.slice(0, PREVIEW_COUNT));
  const hiddenCount = $derived(card.changes.length - PREVIEW_COUNT);
  const title = $derived(
    card.draft
      ? `Primeiro rascunho · ${pluralChanges(card.changes.length)} em relação ao perfil`
      : pluralChanges(card.changes.length)
  );
</script>

<div class="border-border bg-card rounded-2xl border text-sm" data-chat-card="changes">
  <div class="flex items-center gap-2 px-4 py-2.5">
    <p class="text-foreground min-w-0 flex-1 truncate font-medium">{title}</p>
    {#if card.beforeCheckpointId}
      <Button
        variant="ghost"
        size="sm"
        class="text-muted-foreground h-7 shrink-0 gap-1 px-2 text-xs"
        disabled={busy}
        title="Volta o currículo para antes destas alterações"
        onclick={() => card.beforeCheckpointId && onUndo(card.beforeCheckpointId)}
      >
        <Undo2 class="size-3.5" aria-hidden="true" />
        Desfazer
      </Button>
    {/if}
  </div>
  {#if card.changes.length || card.rejected.length}
    <ul class="border-border divide-border divide-y border-t">
      {#each visible as change, index (`${change.itemId}-${index}`)}
        <li class="space-y-1 px-4 py-3">
          <div class="flex items-start justify-between gap-2">
            <p class="text-muted-foreground min-w-0 pt-1 text-xs wrap-anywhere">
              {#if change.scope !== 'selection' && changeScopeLabel(change) !== change.label}
                {changeScopeLabel(change)} ·
              {/if}
              <span class="text-foreground/80 font-medium">{change.label}</span>
            </p>
            <Button
              variant="ghost"
              size="sm"
              class="text-muted-foreground -mr-2 h-7 shrink-0 gap-1 px-2 text-xs"
              aria-label={`Ver no currículo: ${change.label}`}
              title="Ver no currículo"
              onclick={() => onShow([change.itemId])}
            >
              <Eye class="size-3.5" aria-hidden="true" />
              <span class="hidden sm:inline">Ver no currículo</span>
            </Button>
          </div>
          {#if change.removed?.length || change.added?.length}
            <ul class="space-y-1">
              {#each change.removed ?? [] as name, i (i)}
                <li class="text-muted-foreground flex items-start gap-1.5">
                  <Minus class="text-destructive mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span class="min-w-0 wrap-anywhere">
                    <span class="sr-only">Removido:</span>
                    <span class="line-through decoration-1">{name}</span>
                  </span>
                </li>
              {/each}
              {#each change.added ?? [] as name, i (i)}
                <li class="text-foreground flex items-start gap-1.5">
                  <Plus class="text-success mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span class="min-w-0 wrap-anywhere">
                    <span class="sr-only">Adicionado:</span>
                    {name}
                  </span>
                </li>
              {/each}
            </ul>
          {:else}
            {#if change.before}
              <p class="text-muted-foreground line-through decoration-1">{change.before}</p>
            {/if}
            <p class="text-foreground">{change.after}</p>
          {/if}
          {#if change.reason}
            <div
              class="bg-primary/8 text-foreground mt-2 flex items-start gap-2 rounded-lg px-3 py-2"
            >
              <Lightbulb class="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p class="min-w-0 wrap-anywhere">
                <span class="font-medium">Por quê:</span>
                {change.reason}
              </p>
            </div>
          {/if}
        </li>
      {/each}
      {#if hiddenCount > 0}
        <li class="px-2 py-1">
          <Button
            variant="ghost"
            size="sm"
            class="text-muted-foreground h-7 px-2 text-xs"
            aria-expanded={showAll}
            onclick={() => (showAll = !showAll)}
          >
            {showAll ? 'Mostrar menos' : `Ver mais ${pluralChanges(hiddenCount)}`}
          </Button>
        </li>
      {/if}
      {#each card.rejected as item (item.itemId)}
        <li class="space-y-0.5 px-4 py-3">
          <p class="text-warning text-xs font-medium">Mantido como estava · {item.label}</p>
          <p class="text-foreground">{item.reason}</p>
        </li>
      {/each}
    </ul>
  {/if}
</div>
