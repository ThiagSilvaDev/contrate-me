<script lang="ts">
  import type { ChatCard } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { changeScopeLabel, changesSummary, pluralChanges } from '../state/chat-model.js';
  import PlanChangeView from './PlanChangeView.svelte';

  interface Props {
    card: Extract<ChatCard, { kind: 'changes' }>;
    busy: boolean;
    /** Positions of the changes already undone. */
    undone: ReadonlySet<number>;
    /** Undoes some changes, or all of them; what changed later stays. */
    onUndo: (changeIndexes?: number[]) => void;
    /** Opens the résumé preview and points at the changed item. */
    onShow: (itemIds: string[]) => void;
  }

  let { card, busy, undone, onUndo, onShow }: Props = $props();

  /** A first draft can change dozens of items: the rest waits behind a button. */
  const PREVIEW_COUNT = 3;
  let showAll = $state(false);
  const visible = $derived(showAll ? card.changes : card.changes.slice(0, PREVIEW_COUNT));
  const hiddenCount = $derived(card.changes.length - PREVIEW_COUNT);
  const remaining = $derived(card.changes.length - undone.size);
  const canUndo = $derived(card.draft || Boolean(card.beforeCheckpointId));
</script>

<!-- A group, not a landmark: a long chat has many of these cards. -->
<div
  role="group"
  class="border-border bg-card rounded-xl border"
  data-chat-card="changes"
  aria-label={card.draft ? 'Primeiro rascunho' : 'Alterações no currículo'}
>
  <div class="flex min-h-11 items-center gap-3 px-4 py-1.5">
    <p class="text-foreground min-w-0 flex-1 text-sm font-medium">
      {card.draft ? 'Primeiro rascunho' : pluralChanges(card.changes.length)}
      {#if card.draft}
        <span class="text-muted-foreground font-normal">
          {pluralChanges(card.changes.length)} em relação ao Perfil mestre
        </span>
      {/if}
      {#if hiddenCount > 0}
        <span class="text-muted-foreground block text-xs font-normal">
          {changesSummary(card.changes)}
        </span>
      {/if}
    </p>
    <!-- The first draft is undone piece by piece: there is no résumé before it. -->
    {#if canUndo && !card.draft && card.changes.length > 1 && remaining > 0}
      <Button
        variant="ghost"
        size="sm"
        class="text-muted-foreground -mr-2 shrink-0"
        disabled={busy}
        onclick={() => onUndo()}
      >
        Desfazer tudo
      </Button>
    {/if}
  </div>
  {#if card.changes.length || card.rejected.length}
    <ul class="border-border divide-border divide-y border-t">
      {#each visible as change, index (index)}
        {@const gone = undone.has(index)}
        {@const scope = changeScopeLabel(change)}
        <li class="px-4 py-3" data-change-undone={gone || undefined}>
          <div class="mb-1.5 flex flex-wrap items-center justify-between gap-x-3">
            <p class="text-muted-foreground min-w-0 text-xs font-medium wrap-anywhere">
              {change.label}{change.scope === 'selection' || scope === change.label
                ? ''
                : `, ${scope.toLowerCase()}`}
            </p>
            {#if gone}
              <span class="text-muted-foreground text-xs leading-8">Desfeita</span>
            {:else}
              <div class="-mr-2 flex shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  class="text-muted-foreground px-2 text-xs"
                  aria-label={`Ver no currículo: ${change.label}`}
                  onclick={() => onShow([change.itemId])}
                >
                  Ver no currículo
                </Button>
                {#if canUndo}
                  <Button
                    variant="ghost"
                    size="sm"
                    class="text-muted-foreground px-2 text-xs"
                    aria-label={`Desfazer: ${change.label}`}
                    disabled={busy}
                    onclick={() => onUndo([index])}
                  >
                    Desfazer
                  </Button>
                {/if}
              </div>
            {/if}
          </div>
          <div class={gone ? 'opacity-60' : undefined}>
            <PlanChangeView {change} />
          </div>
        </li>
      {/each}
      {#if hiddenCount > 0}
        <li class="px-2 py-1">
          <Button
            variant="ghost"
            size="sm"
            class="text-muted-foreground px-2 text-xs"
            aria-expanded={showAll}
            onclick={() => (showAll = !showAll)}
          >
            {showAll ? 'Mostrar menos' : `Ver mais ${pluralChanges(hiddenCount)}`}
          </Button>
        </li>
      {/if}
      {#each card.rejected as item, index (index)}
        <li class="space-y-0.5 px-4 py-3 text-sm">
          <p class="text-muted-foreground text-xs font-medium">{item.label}, mantido como estava</p>
          <p class="text-foreground">{item.reason}</p>
        </li>
      {/each}
    </ul>
  {/if}
</div>
