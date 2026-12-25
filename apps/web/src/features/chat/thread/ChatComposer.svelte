<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ArrowUp, X } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { sendsMessage } from '$lib/send-key.js';

  interface Props {
    value: string;
    /** What the text is for, shown above the field. */
    title: string;
    placeholder: string;
    /** Why the AI cannot run (missing API key or profile); null when it can. */
    blockedReason: string | null;
    /** What is wrong with the text, said under the field instead of sending it. */
    check?: (text: string) => string | null;
    onSend: (text: string) => void;
    /** Goes back to the actions; absent when typing is the only thing to do. */
    onClose?: () => void;
    /** An optional field next to the send button; it takes the place of the keyboard hint. */
    extra?: Snippet;
  }

  let {
    value = $bindable(''),
    title,
    placeholder,
    blockedReason,
    check,
    onSend,
    onClose,
    extra
  }: Props = $props();

  let textarea = $state<HTMLTextAreaElement | null>(null);
  let problem = $state<string | null>(null);
  const canSend = $derived(!blockedReason && Boolean(value.trim()));

  function send() {
    if (!canSend) return;
    problem = check?.(value) ?? null;
    if (problem) textarea?.focus();
    else onSend(value.trim());
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && onClose && !event.isComposing) {
      event.preventDefault();
      onClose();
      return;
    }
    if (sendsMessage(event)) {
      event.preventDefault();
      send();
    }
  }

  export function focus() {
    textarea?.focus();
  }
</script>

<div
  class={[
    'bg-card rounded-xl border shadow-xs transition-colors',
    problem ? 'border-danger' : 'border-input focus-within:border-ring'
  ]}
>
  {#if onClose}
    <div class="flex items-center justify-between gap-2 pt-2 pr-2 pl-4">
      <p class="text-foreground text-[13px] font-medium">{title}</p>
      <Button
        variant="ghost"
        size="icon-sm"
        class="text-muted-foreground"
        aria-label="Voltar às ações"
        title="Voltar às ações (Esc)"
        onclick={onClose}
      >
        <X class="size-4" aria-hidden="true" />
      </Button>
    </div>
  {/if}
  <!-- The box around it shows the focus, so the field itself has no outline. -->
  <Textarea
    bind:ref={textarea}
    bind:value
    {placeholder}
    rows={1}
    aria-label={title}
    aria-invalid={problem ? true : undefined}
    aria-describedby={problem ? 'composer-problem' : undefined}
    disabled={Boolean(blockedReason)}
    onkeydown={handleKeydown}
    oninput={() => (problem = null)}
    autosize
    class="max-h-52 min-h-13 resize-none overflow-y-auto rounded-none border-0 bg-transparent px-4 pt-3 pb-2 text-base leading-6 shadow-none focus-visible:ring-0 focus-visible:outline-none aria-invalid:ring-0 sm:text-[15px] dark:bg-transparent"
  />
  {#if problem}
    <p id="composer-problem" role="alert" class="text-danger px-4 pb-2 text-[13px]">{problem}</p>
  {/if}
  <div class={['flex items-center justify-between gap-3 pr-2 pb-2', extra ? 'pl-2' : 'pl-4']}>
    {#if extra}
      <div class="min-w-0">{@render extra()}</div>
    {:else}
      <p class="text-muted-foreground hidden text-xs sm:pointer-fine:block">
        Enter envia, Shift+Enter quebra a linha
      </p>
    {/if}
    <Button
      size="icon"
      class="disabled:bg-muted disabled:text-muted-foreground ml-auto disabled:opacity-100"
      aria-label="Enviar"
      title="Enviar (Enter) · Shift+Enter quebra a linha"
      disabled={!canSend}
      onclick={send}
    >
      <ArrowUp class="size-5" aria-hidden="true" />
    </Button>
  </div>
</div>
