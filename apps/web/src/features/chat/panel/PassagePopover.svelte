<script lang="ts">
  import { tick } from 'svelte';
  import {
    ArrowLeft,
    ArrowUp,
    ChevronDown,
    ChevronUp,
    EyeOff,
    MessageCircleQuestion,
    PencilLine,
    TextCursorInput
  } from '@lucide/svelte';
  import type { ChatIntent } from '@vitfolio/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Popover from '$lib/components/ui/popover/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { sendsMessage } from '$lib/send-key.js';
  import type { PreviewItem } from './preview-marks.js';

  interface Props {
    item: PreviewItem;
    /** The passage on the page, which the popover stays next to. */
    anchor: HTMLElement;
    /** A turn is running, so nothing can be sent or edited. */
    running: boolean;
    /** Why the AI cannot run; null when it can. */
    blockedReason: string | null;
    /** Text typed about this passage and not sent yet. */
    drafts: Record<ChatIntent, string>;
    onDraft: (intent: ChatIntent, text: string) => void;
    onSend: (intent: ChatIntent, text: string) => void;
    onEdit: () => void;
    onHide: () => void;
    onMove: (direction: 'up' | 'down') => void;
    onClose: () => void;
  }

  let {
    item,
    anchor,
    running,
    blockedReason,
    drafts,
    onDraft,
    onSend,
    onEdit,
    onHide,
    onMove,
    onClose
  }: Props = $props();

  const COPY: Record<ChatIntent, { title: string; placeholder: string }> = {
    edit: {
      title: 'Pedir um ajuste neste trecho',
      placeholder: 'O que mudar? Ex.: deixe mais curto'
    },
    question: {
      title: 'Fazer uma pergunta sobre este trecho',
      placeholder: 'O que você quer saber?'
    }
  };

  // Reopening a passage goes back to the text left there. The parent keys this by passage.
  // svelte-ignore state_referenced_locally
  let intent = $state<ChatIntent | null>(
    drafts.edit.trim() ? 'edit' : drafts.question.trim() ? 'question' : null
  );
  let content = $state<HTMLElement | null>(null);
  let field = $state<HTMLTextAreaElement | null>(null);

  async function open(next: ChatIntent) {
    intent = next;
    await tick();
    field?.focus();
  }

  async function back() {
    const from = intent;
    intent = null;
    await tick();
    content?.querySelector<HTMLElement>(`[data-passage-action="${from}"]`)?.focus();
  }

  function send() {
    const text = intent ? drafts[intent].trim() : '';
    if (intent && text && !running && !blockedReason) onSend(intent, text);
  }
</script>

<Popover.Root
  open
  onOpenChange={(isOpen) => {
    if (!isOpen) onClose();
  }}
>
  <Popover.Content
    bind:ref={content}
    customAnchor={anchor}
    side="bottom"
    align="end"
    sideOffset={6}
    collisionPadding={12}
    class={[
      'max-w-[calc(100vw-1.5rem)] gap-1.5 rounded-xl p-1.5 shadow-lg',
      intent ? 'w-96' : 'w-auto'
    ]}
    aria-label={`Ações para ${item.label}`}
    onInteractOutside={(event) => {
      // Another click on a passage selects or clears it by itself.
      if (event.target instanceof Element && event.target.closest('[data-preview-item]')) {
        event.preventDefault();
      }
    }}
    onOpenAutoFocus={(event) => {
      if (!intent) return;
      event.preventDefault();
      field?.focus();
    }}
    onCloseAutoFocus={(event) => {
      event.preventDefault();
      anchor.focus({ preventScroll: true });
    }}
  >
    {#if intent}
      {@const mode = intent}
      <div class="flex items-center gap-1">
        <Button
          size="icon-sm"
          variant="ghost"
          class="text-muted-foreground"
          aria-label="Voltar às ações do trecho"
          onclick={() => void back()}
        >
          <ArrowLeft class="size-4" aria-hidden="true" />
        </Button>
        <p class="text-foreground text-xs font-medium">{COPY[mode].title}</p>
      </div>
      <div class="flex items-end gap-1.5">
        <Textarea
          bind:ref={field}
          class="max-h-40 min-h-9 flex-1 overflow-y-auto text-base sm:text-sm"
          rows={1}
          autosize
          aria-label={COPY[mode].title}
          placeholder={COPY[mode].placeholder}
          value={drafts[mode]}
          oninput={(event) => onDraft(mode, event.currentTarget.value)}
          onkeydown={(event) => {
            if (!sendsMessage(event)) return;
            event.preventDefault();
            send();
          }}
        />
        <Button
          size="icon-lg"
          class="rounded-full"
          aria-label="Enviar"
          title="Enviar (Enter) · Shift+Enter quebra a linha"
          disabled={running || Boolean(blockedReason) || !drafts[mode].trim()}
          onclick={send}
        >
          <ArrowUp class="size-4" aria-hidden="true" />
        </Button>
      </div>
    {:else}
      <div class="flex flex-wrap items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          data-passage-action="edit"
          disabled={running || Boolean(blockedReason)}
          onclick={() => void open('edit')}
        >
          <PencilLine class="size-3.5" aria-hidden="true" />
          Pedir um ajuste
        </Button>
        <Button
          size="sm"
          variant="ghost"
          data-passage-action="question"
          disabled={running || Boolean(blockedReason)}
          onclick={() => void open('question')}
        >
          <MessageCircleQuestion class="size-3.5" aria-hidden="true" />
          Fazer uma pergunta
        </Button>
        {#if item.editable}
          <Button size="sm" variant="ghost" disabled={running} onclick={onEdit}>
            <TextCursorInput class="size-3.5" aria-hidden="true" />
            Editar texto
          </Button>
        {/if}
        {#if item.hideable}
          <Button size="sm" variant="ghost" disabled={running} onclick={onHide}>
            <EyeOff class="size-3.5" aria-hidden="true" />
            Ocultar
          </Button>
        {/if}
        {#if item.canMove}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Mover para cima"
            title="Mover para cima"
            disabled={running || !item.canMove.up}
            onclick={() => onMove('up')}
          >
            <ChevronUp class="size-4" aria-hidden="true" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Mover para baixo"
            title="Mover para baixo"
            disabled={running || !item.canMove.down}
            onclick={() => onMove('down')}
          >
            <ChevronDown class="size-4" aria-hidden="true" />
          </Button>
        {/if}
      </div>
    {/if}
    {#if running || blockedReason}
      <p class="text-muted-foreground px-2 pb-1 text-xs" role="status">
        {running ? 'Aguarde a IA terminar para mexer neste trecho.' : blockedReason}
      </p>
    {/if}
  </Popover.Content>
</Popover.Root>
