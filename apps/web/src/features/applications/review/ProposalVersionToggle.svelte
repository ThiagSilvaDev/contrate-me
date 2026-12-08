<script lang="ts">
  import { Check, RotateCcw } from '@lucide/svelte';
  import type { ProposalDecision } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as ToggleGroup from '$lib/components/ui/toggle-group/index.js';
  import { differsFromOriginalText, hasProposalAiChange } from './review-metrics.js';

  interface Props {
    original: string;
    proposed: string;
    decision: ProposalDecision;
    finalText: string;
    ariaLabel: string;
    variant?: 'surface' | 'subtle';
  }

  let {
    original,
    proposed,
    decision = $bindable(),
    finalText = $bindable(),
    ariaLabel,
    variant = 'subtle'
  }: Props = $props();

  const hasAiChange = $derived(hasProposalAiChange(original, proposed));
  const differsFromOriginal = $derived(differsFromOriginalText(original, finalText));

  /** "edited" matches neither side, so nothing is selected. */
  const selected = $derived(
    decision === 'approved' ? 'approved' : decision === 'original' ? 'original' : ''
  );

  const groupClass = $derived(
    variant === 'surface'
      ? 'border-border bg-card rounded-lg border p-0.5'
      : 'border-border bg-muted/80 rounded-lg border p-0.5'
  );

  const itemClass = $derived(
    variant === 'surface'
      ? 'h-auto min-h-0 rounded-md px-2.5 py-0.5 text-[11px] text-muted-foreground hover:bg-transparent'
      : 'h-auto min-h-6 rounded-md px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-transparent'
  );

  const approvedActiveClass = $derived(
    variant === 'surface'
      ? 'data-[state=on]:bg-success/10 data-[state=on]:text-success'
      : 'data-[state=on]:bg-card data-[state=on]:text-success data-[state=on]:shadow-xs'
  );

  const originalActiveClass = $derived(
    variant === 'surface'
      ? 'data-[state=on]:bg-muted data-[state=on]:text-foreground'
      : 'data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs'
  );

  function choose(next: string) {
    // Clicking the active side would clear the group; the decision always stays on one side.
    if (next === 'approved') selectApproved();
    else if (next === 'original') selectOriginal();
  }

  function selectApproved() {
    decision = 'approved';
    finalText = proposed;
  }

  function selectOriginal() {
    decision = 'original';
    finalText = original;
  }
</script>

{#if hasAiChange}
  <ToggleGroup.Root
    type="single"
    size="sm"
    spacing={0.5}
    aria-label={ariaLabel}
    bind:value={() => selected, (next) => choose(next as string)}
    class={groupClass}
  >
    <ToggleGroup.Item value="approved" class={`${itemClass} ${approvedActiveClass}`}>
      {#if decision === 'approved'}
        <Check class="h-3 w-3" aria-hidden="true" />
      {/if}
      Sugestão
    </ToggleGroup.Item>
    <ToggleGroup.Item value="original" class={`${itemClass} ${originalActiveClass}`}>
      Original
    </ToggleGroup.Item>
  </ToggleGroup.Root>
{:else if differsFromOriginal}
  <Button
    variant="outline"
    size="xs"
    onclick={selectOriginal}
    class="bg-card text-muted-foreground hover:text-foreground text-[11px]"
  >
    <RotateCcw aria-hidden="true" />
    Restaurar original
  </Button>
{/if}
