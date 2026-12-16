<script lang="ts">
  import { Check, PencilLine } from '@lucide/svelte';
  import type { ChatCard } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';

  type SuggestionCard = Extract<ChatCard, { kind: 'edit_suggestion' }>;

  interface Props {
    card: SuggestionCard;
    /** The user already sent this edit. */
    applied: boolean;
    busy: boolean;
    onApply: (card: SuggestionCard) => void;
  }

  let { card, applied, busy, onApply }: Props = $props();
</script>

<div
  class="border-border bg-card flex flex-wrap items-center gap-3 rounded-2xl border p-4 text-sm"
  data-chat-card="edit_suggestion"
>
  <p class="text-foreground min-w-40 flex-1">{card.instruction}</p>
  {#if applied}
    <span class="text-muted-foreground inline-flex items-center gap-1 text-xs">
      <Check class="size-3.5" aria-hidden="true" /> Ajuste enviado
    </span>
  {:else}
    <Button size="sm" variant="outline" disabled={busy} onclick={() => onApply(card)}>
      <PencilLine class="size-3.5" aria-hidden="true" />
      Aplicar este ajuste
    </Button>
  {/if}
</div>
