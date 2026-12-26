<script lang="ts">
  import { Check, ChevronDown, Copy, RotateCcw } from '@lucide/svelte';
  import type {
    ApplicationDetail,
    ChatAnswer,
    ChatCard,
    ChatMessage,
    FullProfile
  } from '@vitfolio/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { toast } from '../../../lib/toast.svelte.js';
  import { isLongText } from '../state/chat-model.js';
  import type { SideTab } from '../panel/ChatSidePanel.svelte';
  import ChatCardView from '../cards/ChatCardView.svelte';

  interface Props {
    message: ChatMessage;
    application: ApplicationDetail | null;
    profile: FullProfile | null;
    busy: boolean;
    isLast: boolean;
    /** The whole reply, on its last message only: that is where its actions go. */
    replyText: string | null;
    questionsOpen: boolean;
    answerDrafts: Record<string, string>;
    isLatestDocuments: boolean;
    /** Positions of this message's changes already undone. */
    undone: ReadonlySet<number>;
    onUndo: (changeIndexes?: number[]) => void;
    /** Takes back the undo this note is about, while it is the latest change. */
    onRedo?: () => void;
    onRetry: () => void;
    onAnswerDraft: (questionId: string, text: string) => void;
    onSubmitAnswers: (answers: ChatAnswer[]) => void;
    onApplyEdit: (card: Extract<ChatCard, { kind: 'edit_suggestion' }>) => void;
    isApplied: (instruction: string) => boolean;
    onOpenPanel: (tab: SideTab) => void;
    onShowChanges: (itemIds: string[]) => void;
    onGenerate: () => void;
    onDownload: () => void;
    onProfileAdded: (application: ApplicationDetail, profile: FullProfile) => void;
  }

  let {
    message,
    application,
    profile,
    busy,
    isLast,
    replyText,
    questionsOpen,
    answerDrafts,
    isLatestDocuments,
    undone,
    onUndo,
    onRedo,
    onRetry,
    onAnswerDraft,
    onSubmitAnswers,
    onApplyEdit,
    isApplied,
    onOpenPanel,
    onShowChanges,
    onGenerate,
    onDownload,
    onProfileAdded
  }: Props = $props();

  let copied = $state(false);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;

  let expanded = $state(false);
  const collapsible = $derived(message.role === 'user' && isLongText(message.text));

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => (copied = false), 2000);
    } catch {
      toast.error('Não foi possível copiar o texto.');
    }
  }
</script>

{#snippet cards()}
  {#each message.cards as card, index (`${message.id}-${index}`)}
    <ChatCardView
      {card}
      {application}
      {profile}
      {busy}
      canRetry={isLast}
      {questionsOpen}
      {answerDrafts}
      {isLatestDocuments}
      {undone}
      {onUndo}
      {onRetry}
      {onAnswerDraft}
      {onSubmitAnswers}
      {onApplyEdit}
      {isApplied}
      {onOpenPanel}
      {onShowChanges}
      {onGenerate}
      {onDownload}
      {onProfileAdded}
    />
  {/each}
{/snippet}

{#snippet copyButton(text: string, label: string, className: string)}
  <Button
    variant="ghost"
    size="icon-sm"
    class={[
      'text-muted-foreground size-8 rounded-lg transition-opacity focus-visible:opacity-100',
      className
    ]}
    aria-label={copied ? 'Copiado' : label}
    title={copied ? 'Copiado' : label}
    onclick={() => void copyText(text)}
  >
    {#if copied}
      <Check class="size-4" aria-hidden="true" />
    {:else}
      <Copy class="size-4" aria-hidden="true" />
    {/if}
  </Button>
{/snippet}

{#if message.role === 'user'}
  <div class="group flex flex-col items-end gap-1" data-chat-message="user">
    {#if message.references.length}
      <div class="flex max-w-[85%] flex-wrap justify-end gap-1 sm:max-w-[75%]">
        {#each message.references as reference (reference.itemId)}
          <span
            class="border-border text-muted-foreground max-w-full truncate rounded-md border px-2 py-0.5 text-xs"
            title={reference.text}
          >
            {reference.label}
          </span>
        {/each}
      </div>
    {/if}
    <div
      class="bg-muted text-foreground max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-6 sm:max-w-[75%]"
    >
      <p
        class={['wrap-break-word whitespace-pre-wrap', collapsible && !expanded && 'line-clamp-6']}
      >
        {message.text}
      </p>
      {#if collapsible}
        <button
          type="button"
          class="text-muted-foreground hover:text-foreground mt-1.5 inline-flex min-h-6 items-center gap-1 text-sm font-medium"
          aria-expanded={expanded}
          onclick={() => (expanded = !expanded)}
        >
          {expanded ? 'Mostrar menos' : 'Mostrar mais'}
          <ChevronDown
            class={['size-4 transition-transform', expanded && 'rotate-180']}
            aria-hidden="true"
          />
        </button>
      {/if}
    </div>
    {#if message.status === 'interrupted'}
      <div class="text-muted-foreground flex items-center gap-1 text-xs">
        <span>Interrompido</span>
        {#if isLast}
          <span aria-hidden="true">·</span>
          <button
            type="button"
            class="text-foreground/80 hover:text-foreground inline-flex min-h-6 items-center gap-1 font-medium hover:underline disabled:pointer-events-none disabled:opacity-50"
            disabled={busy}
            onclick={onRetry}
          >
            <RotateCcw class="size-3" aria-hidden="true" />
            Enviar de novo
          </button>
        {/if}
      </div>
    {/if}
    {@render copyButton(
      message.text,
      'Copiar mensagem',
      'sm:opacity-0 sm:group-hover:opacity-100 -mb-6'
    )}
  </div>
{:else if message.role === 'note'}
  <div class="space-y-2" data-chat-message="note">
    {#if message.text}
      <p class="text-muted-foreground text-center text-xs">
        {message.text}
        {#if onRedo}
          <button
            type="button"
            class="text-foreground/80 hover:text-foreground ml-1 min-h-6 font-medium hover:underline disabled:pointer-events-none disabled:opacity-50"
            disabled={busy}
            onclick={onRedo}
          >
            Refazer
          </button>
        {/if}
      </p>
    {/if}
    {@render cards()}
  </div>
{:else}
  <div class="group space-y-3" data-chat-message="assistant">
    {#if message.text}
      <p class="text-foreground text-[15px] leading-7 wrap-break-word whitespace-pre-wrap">
        {message.text}
      </p>
    {/if}
    {@render cards()}
    {#if replyText}
      {@render copyButton(
        replyText,
        'Copiar resposta',
        ['-mt-1 -mb-3 -ml-2', !isLast && 'sm:opacity-0 sm:group-hover:opacity-100']
          .filter(Boolean)
          .join(' ')
      )}
    {/if}
  </div>
{/if}
