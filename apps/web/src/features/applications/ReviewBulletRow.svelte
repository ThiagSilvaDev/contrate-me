<script lang="ts">
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { Sparkles } from '@lucide/svelte';
  import type { ProposalDecision, WritingLintWarning } from '@contrate-me/shared';
  import EditableDiffField from './review/EditableDiffField.svelte';
  import ProposalVersionToggle from './review/ProposalVersionToggle.svelte';
  import WritingLintHints from './review/WritingLintHints.svelte';
  import { differsFromOriginalText, hasProposalAiChange } from './review/review-metrics.js';
  import { quoteForInstruction, useReviewAssist } from './review/review-assist.svelte.js';
  import { reviewItemId } from './fit/fit-evidence.js';

  interface BulletModel {
    id: string;
    included: boolean;
    original: string;
    proposed: string;
    reason?: string;
    decision: ProposalDecision;
    finalText: string;
  }

  interface Props {
    bullet: BulletModel;
    /** Record name used in assistant instructions. */
    recordLabel?: string;
    /** Writing hints for the bullet's resolved text. */
    warnings?: WritingLintWarning[];
  }

  let { bullet = $bindable(), recordLabel = '', warnings = [] }: Props = $props();

  const hasAiChange = $derived(hasProposalAiChange(bullet.original, bullet.proposed));
  const differsFromOriginal = $derived(differsFromOriginalText(bullet.original, bullet.finalText));
  const edited = $derived(bullet.decision === 'edited' && differsFromOriginal);
  const assist = useReviewAssist();
  const changedByAi = $derived(assist?.changed(bullet.id) ?? false);

  function ask() {
    const quote = quoteForInstruction(bullet.finalText || bullet.original);
    assist?.ask(`No bullet "${quote}"${recordLabel ? ` de ${recordLabel}` : ''}, `);
  }
</script>

<div
  id={reviewItemId(bullet.id)}
  class={[
    'group/bullet grid scroll-mt-24 grid-cols-[1rem_minmax(0,1fr)_auto] items-start gap-x-3 rounded-lg py-1',
    changedByAi && 'bg-primary/5 ring-primary/30 -mx-1.5 px-1.5 ring-1'
  ]}
>
  <Checkbox
    bind:checked={bullet.included}
    aria-label="Incluir bullet no currículo"
    class="mt-1.5 justify-self-start"
  />

  {#if bullet.included}
    <div class="min-w-0">
      <EditableDiffField
        original={bullet.original}
        proposed={bullet.proposed}
        bind:decision={bullet.decision}
        bind:finalText={bullet.finalText}
        reason={bullet.reason}
        rows={1}
        ariaLabel="Texto final do bullet"
        showCount={false}
      />
      <WritingLintHints {warnings} />
    </div>
  {:else}
    <p class="text-muted-foreground min-w-0 truncate py-1 text-xs line-through">
      {bullet.finalText || bullet.original}
    </p>
  {/if}

  <div class="flex items-center justify-end gap-1.5 pt-0.5">
    {#if bullet.included && (hasAiChange || differsFromOriginal)}
      {#if edited}
        <span class="text-primary text-xs font-medium">Editado</span>
      {/if}
      <ProposalVersionToggle
        original={bullet.original}
        proposed={bullet.proposed}
        bind:decision={bullet.decision}
        bind:finalText={bullet.finalText}
        ariaLabel="Versão do bullet"
      />
    {:else if !bullet.included}
      <span class="text-muted-foreground text-xs">Oculto</span>
    {/if}
    {#if assist && bullet.included}
      <button
        type="button"
        onclick={ask}
        aria-label="Pedir à IA um ajuste neste bullet"
        title="Pedir à IA um ajuste neste bullet"
        class="text-primary hover:bg-primary/10 inline-flex size-6 items-center justify-center rounded-md opacity-0 transition group-focus-within/bullet:opacity-100 group-hover/bullet:opacity-100 focus-visible:opacity-100"
      >
        <Sparkles class="size-3.5" aria-hidden="true" />
      </button>
    {/if}
  </div>
</div>
