<script lang="ts">
  import { ChevronDown, Eye, Undo2 } from '@lucide/svelte';
  import type { ChatCard } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import { changeScopeLabel, pluralChanges } from '../chat-model.js';

  interface Props {
    card: Extract<ChatCard, { kind: 'changes' }>;
    busy: boolean;
    onUndo: (checkpointId: string) => void;
    /** Opens the résumé preview and points at the changed items. */
    onShow: (itemIds: string[]) => void;
  }

  let { card, busy, onUndo, onShow }: Props = $props();

  let open = $state(false);
  const title = $derived(
    card.draft
      ? `Primeiro rascunho · ${pluralChanges(card.changes.length)} em relação ao perfil`
      : pluralChanges(card.changes.length)
  );
</script>

<div class="border-border bg-card rounded-2xl border text-sm" data-chat-card="changes">
  <Collapsible.Root bind:open>
    <div class="flex items-center gap-2 px-4 py-2.5">
      <Collapsible.Trigger
        class="text-foreground hover:text-foreground/80 flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium"
        disabled={!card.changes.length && !card.rejected.length}
      >
        <ChevronDown
          class={['size-4 shrink-0 transition-transform', open && 'rotate-180']}
          aria-hidden="true"
        />
        <span class="truncate">{title}</span>
        {#if card.rejected.length}
          <span class="text-warning shrink-0 text-xs font-normal">
            · {card.rejected.length} mantida(s) sem evidência
          </span>
        {/if}
      </Collapsible.Trigger>
      {#if card.changes.length}
        <Button
          variant="ghost"
          size="sm"
          class="text-muted-foreground h-7 shrink-0 gap-1 px-2 text-xs"
          aria-label="Ver no currículo"
          title="Ver no currículo"
          onclick={() => onShow(card.changes.map(({ itemId }) => itemId))}
        >
          <Eye class="size-3.5" aria-hidden="true" />
          <span class="hidden sm:inline">Ver no currículo</span>
        </Button>
      {/if}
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
    <Collapsible.Content>
      <ul class="border-border divide-border divide-y border-t">
        {#each card.changes as change, index (`${change.itemId}-${index}`)}
          <li class="space-y-1 px-4 py-2.5">
            <p class="text-muted-foreground text-xs">
              {changeScopeLabel(change)} · <span class="text-foreground/80">{change.label}</span>
            </p>
            {#if change.before}
              <p class="text-muted-foreground text-xs line-through decoration-1">
                {change.before}
              </p>
            {/if}
            <p class="text-foreground text-xs">{change.after}</p>
            {#if change.reason}
              <p class="text-muted-foreground text-[11px] italic">{change.reason}</p>
            {/if}
          </li>
        {/each}
        {#each card.rejected as item (item.itemId)}
          <li class="space-y-0.5 px-4 py-2.5">
            <p class="text-warning text-xs font-medium">Mantido como estava · {item.label}</p>
            <p class="text-muted-foreground text-xs">{item.reason}</p>
          </li>
        {/each}
      </ul>
    </Collapsible.Content>
  </Collapsible.Root>
</div>
