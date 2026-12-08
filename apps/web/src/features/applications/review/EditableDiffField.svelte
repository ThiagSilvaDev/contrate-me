<script lang="ts">
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { tick } from 'svelte';
  import { Pencil, Sparkles } from '@lucide/svelte';
  import { MAX_BULLET_CONTENT_LENGTH, type ProposalDecision } from '@contrate-me/shared';
  import { diffWords } from '../../../lib/text-diff.js';
  import { differsFromOriginalText } from './review-metrics.js';

  interface Props {
    original: string;
    proposed?: string;
    decision: ProposalDecision;
    finalText: string;
    reason?: string;
    rows?: number;
    maxlength?: number;
    ariaLabel: string;
    diffPaddingClass?: string;
    /** Shows the "n / max" character counter below the field. */
    showCount?: boolean;
  }

  let {
    original,
    decision = $bindable(),
    finalText = $bindable(),
    reason = '',
    rows = 2,
    maxlength = MAX_BULLET_CONTENT_LENGTH,
    ariaLabel,
    diffPaddingClass = 'px-2 py-1',
    showCount = true
  }: Props = $props();

  let editing = $state(false);
  let field: HTMLTextAreaElement | null = $state(null);

  const differsFromOriginal = $derived(differsFromOriginalText(original, finalText));
  // The text reads as plain text until it is clicked; only changes are marked.
  const showDiff = $derived(differsFromOriginal && decision !== 'original');
  // Each token after the first starts with the space that separates it from the previous one.
  const tokens = $derived(
    (showDiff
      ? diffWords(original, finalText)
      : [{ type: 'same' as const, text: decision === 'original' ? original : finalText }]
    ).map((token, idx) => ({
      ...token,
      gap: idx > 0 ? ' ' : ''
    }))
  );
  // AI suggestions read as green; the user's own rewrites use the primary color.
  const addedClass = $derived(
    decision === 'edited'
      ? 'bg-primary/15 text-foreground decoration-primary/60'
      : 'bg-success/15 text-foreground decoration-success/60'
  );

  async function startEditing() {
    editing = true;
    await tick();
    field?.focus();
    field?.setSelectionRange(field.value.length, field.value.length);
  }
</script>

{#if !editing}
  <button
    type="button"
    onclick={startEditing}
    title="Clique para editar"
    class={`group/diff hover:bg-muted/60 focus-visible:ring-primary/20 relative block w-full rounded-lg text-left text-[13px] leading-relaxed transition focus-visible:ring-2 focus-visible:outline-none ${diffPaddingClass} pr-7`}
  >
    <span class="sr-only"
      >{ariaLabel}{showDiff ? '. Alterações em relação ao original' : ''}; ative para editar:
    </span>
    {#each tokens as token, idx (idx)}
      {token.gap}{#if token.type === 'removed'}<del
          class="text-muted-foreground decoration-danger/60 line-through decoration-1"
          ><span class="sr-only">removido: </span>{token.text}</del
        >{:else if token.type === 'added'}<ins
          class={`rounded-xs px-0.5 no-underline ${addedClass}`}
          ><span class="sr-only">adicionado: </span>{token.text}</ins
        >{:else}<span class="text-foreground">{token.text}</span>{/if}
    {/each}
    <Pencil
      class="text-muted-foreground absolute top-1.5 right-2 size-3.5 opacity-0 transition group-hover/diff:opacity-100 group-focus-visible/diff:opacity-100"
      aria-hidden="true"
    />
  </button>
{:else}
  <Textarea
    bind:ref={field}
    {rows}
    {maxlength}
    bind:value={finalText}
    autosize
    oninput={() => (decision = 'edited')}
    onblur={() => (editing = false)}
    aria-label={ariaLabel}
    class={`bg-muted/70 focus-visible:border-primary focus-visible:bg-card focus-visible:ring-primary/15 min-h-0 w-full text-[13px] leading-relaxed shadow-none ${diffPaddingClass}`}
  />
{/if}

{#if reason || (showCount && editing)}
  <div class="flex items-start justify-between gap-2">
    {#if reason}
      <p class="text-primary/90 flex items-start gap-1.5 text-[11px] leading-snug">
        <Sparkles class="text-primary mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
        <span>{reason}</span>
      </p>
    {:else}
      <span></span>
    {/if}
    {#if showCount && editing}
      <span class="text-muted-foreground shrink-0 text-[10px]">
        {finalText.length} / {maxlength}
      </span>
    {/if}
  </div>
{/if}
