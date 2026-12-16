<script lang="ts">
  import { ArrowUp, Square, X } from '@lucide/svelte';
  import type { ChatReference, ModelChoice } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import ModelSelector from '../../components/ui/ModelSelector.svelte';

  interface Props {
    value: string;
    references: ChatReference[];
    placeholder: string;
    /** A turn is running: the send button becomes "Parar". */
    running: boolean;
    /** Why the AI cannot run (missing API key or profile); null when it can. */
    blockedReason: string | null;
    model: ModelChoice;
    suggestions: string[];
    onModelChange: (model: ModelChoice) => void;
    onSend: (text: string) => void;
    onStop: () => void;
  }

  let {
    value = $bindable(''),
    references = $bindable([]),
    placeholder,
    running,
    blockedReason,
    model,
    suggestions,
    onModelChange,
    onSend,
    onStop
  }: Props = $props();

  let textarea = $state<HTMLTextAreaElement | null>(null);
  const canSend = $derived(!running && !blockedReason && Boolean(value.trim()));

  function send() {
    if (!canSend) return;
    onSend(value.trim());
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      send();
    }
  }

  export function focus() {
    textarea?.focus();
  }
</script>

<div class="space-y-2">
  {#if suggestions.length && !running && !blockedReason}
    <!-- One scrolling row on phones, wrapped lines on wider screens. -->
    <div
      class="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 sm:flex-wrap sm:overflow-visible"
      aria-label="Sugestões"
    >
      {#each suggestions as suggestion (suggestion)}
        <button
          type="button"
          class="border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted shrink-0 rounded-full border px-2.5 py-1 text-xs whitespace-nowrap transition-colors sm:whitespace-normal"
          onclick={() => onSend(suggestion)}
        >
          {suggestion}
        </button>
      {/each}
    </div>
  {/if}

  <div
    class="border-input bg-card focus-within:ring-ring/40 rounded-2xl border shadow-xs focus-within:ring-2"
  >
    {#if references.length}
      <div class="flex flex-wrap gap-1 px-3 pt-2.5">
        {#each references as reference (reference.itemId)}
          <span
            class="bg-muted text-foreground/80 inline-flex max-w-full items-center gap-1 rounded-md px-2 py-0.5 text-[11px]"
            title={reference.text}
          >
            <span class="truncate">{reference.label}</span>
            <button
              type="button"
              class="text-muted-foreground hover:text-foreground"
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
    <Textarea
      bind:ref={textarea}
      bind:value
      {placeholder}
      rows={1}
      aria-label="Mensagem para a IA"
      disabled={Boolean(blockedReason)}
      onkeydown={handleKeydown}
      autosize
      class="max-h-48 min-h-11 resize-none overflow-y-auto border-0 bg-transparent px-3.5 py-3 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
    />
    <div class="flex items-center gap-2 px-2.5 pb-2.5">
      <ModelSelector
        value={model}
        onchange={onModelChange}
        disabled={running}
        ariaLabel="Modelo e raciocínio da IA"
        class="h-8 min-w-0 border-0 shadow-none"
      />
      <span class="text-muted-foreground hidden flex-1 truncate text-[11px] sm:block">
        {blockedReason ?? 'Enter envia · Shift+Enter quebra a linha'}
      </span>
      {#if running}
        <Button
          size="icon-sm"
          variant="secondary"
          class="ml-auto rounded-full"
          aria-label="Parar"
          title="Parar"
          onclick={onStop}
        >
          <Square class="size-3.5 fill-current" aria-hidden="true" />
        </Button>
      {:else}
        <Button
          size="icon-sm"
          class="ml-auto rounded-full"
          aria-label="Enviar"
          title="Enviar"
          disabled={!canSend}
          onclick={send}
        >
          <ArrowUp class="size-4" aria-hidden="true" />
        </Button>
      {/if}
    </div>
  </div>
</div>
