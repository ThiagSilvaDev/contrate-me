<script lang="ts">
  import { ArrowUp, X } from '@lucide/svelte';
  import type { ChatReference, ModelChoice } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import ModelSelector from '../../components/ui/ModelSelector.svelte';

  interface Props {
    value: string;
    references: ChatReference[];
    /** What the text is for, shown above the field. */
    title: string;
    placeholder: string;
    /** Why the AI cannot run (missing API key or profile); null when it can. */
    blockedReason: string | null;
    model: ModelChoice;
    onModelChange: (model: ModelChoice) => void;
    onSend: (text: string) => void;
    /** Goes back to the actions; absent when typing is the only thing to do. */
    onClose?: () => void;
  }

  let {
    value = $bindable(''),
    references = $bindable([]),
    title,
    placeholder,
    blockedReason,
    model,
    onModelChange,
    onSend,
    onClose
  }: Props = $props();

  let textarea = $state<HTMLTextAreaElement | null>(null);
  const canSend = $derived(!blockedReason && Boolean(value.trim()));

  function send() {
    if (!canSend) return;
    onSend(value.trim());
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && onClose && !event.isComposing) {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      send();
    }
  }

  export function focus() {
    textarea?.focus();
  }
</script>

<div
  class="border-input focus-within:border-ring bg-card dark:bg-muted rounded-[1.75rem] border shadow-[0_4px_20px_rgb(0_0_0/0.06)] transition-colors"
>
  {#if onClose}
    <div class="flex items-center justify-between gap-2 pt-2.5 pr-3 pl-5">
      <p class="text-foreground text-[13px] font-medium">{title}</p>
      <Button
        variant="ghost"
        size="icon-sm"
        class="text-muted-foreground rounded-full"
        aria-label="Voltar às ações"
        title="Voltar às ações (Esc)"
        onclick={onClose}
      >
        <X class="size-4" aria-hidden="true" />
      </Button>
    </div>
  {/if}
  {#if references.length}
    <div class="flex flex-wrap gap-1.5 px-4 pt-3.5">
      {#each references as reference (reference.itemId)}
        <span
          class="bg-muted dark:bg-card text-foreground/80 inline-flex max-w-full items-center gap-1 rounded-full py-1 pr-1.5 pl-3 text-xs"
          title={reference.text}
        >
          <span class="truncate">{reference.label}</span>
          <button
            type="button"
            class="text-muted-foreground hover:text-foreground rounded-full p-0.5"
            aria-label={`Remover ${reference.label}`}
            onclick={() =>
              (references = references.filter(({ itemId }) => itemId !== reference.itemId))}
          >
            <X class="size-3" aria-hidden="true" />
          </button>
        </span>
      {/each}
    </div>
  {/if}
  <!-- The box around it shows the focus, so the field itself has no outline. -->
  <Textarea
    bind:ref={textarea}
    bind:value
    {placeholder}
    rows={1}
    aria-label={title}
    disabled={Boolean(blockedReason)}
    onkeydown={handleKeydown}
    autosize
    class="max-h-52 min-h-13 resize-none overflow-y-auto rounded-t-[1.75rem] rounded-b-none border-0 bg-transparent px-5 pt-4 pb-2 text-base leading-6 shadow-none focus-visible:ring-0 focus-visible:outline-none sm:text-[15px] dark:bg-transparent"
  />
  <div class="flex items-center justify-end gap-1.5 px-3 pb-3">
    <ModelSelector
      value={model}
      onchange={onModelChange}
      ariaLabel="Modelo e raciocínio da IA"
      class="text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-card h-9 min-w-0 rounded-full border-0 bg-transparent px-3 text-[13px] shadow-none dark:bg-transparent"
    />
    <Button
      size="icon"
      class="disabled:bg-muted-foreground/25 disabled:text-card rounded-full disabled:opacity-100"
      aria-label="Enviar"
      title="Enviar (Enter) · Shift+Enter quebra a linha"
      disabled={!canSend}
      onclick={send}
    >
      <ArrowUp class="size-5" aria-hidden="true" />
    </Button>
  </div>
</div>
