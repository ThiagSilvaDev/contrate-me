<script lang="ts">
  import { Check, Copy, RotateCcw, Sparkles } from '@lucide/svelte';
  import type { ApplicationDetail, ChatMessage, FullProfile } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { toast } from '../../lib/toast.svelte.js';
  import type { SideTab } from './ChatSidePanel.svelte';
  import ChatCardView from './cards/ChatCardView.svelte';

  interface Props {
    message: ChatMessage;
    application: ApplicationDetail | null;
    profile: FullProfile | null;
    busy: boolean;
    isLast: boolean;
    canProceed: boolean;
    isLatestDocuments: boolean;
    onUndo: (checkpointId: string) => void;
    onRetry: () => void;
    onProceed: () => void;
    onAnswer: (index: number, question: string) => void;
    onOpenPanel: (tab: SideTab) => void;
    onGenerate: () => void;
    onProfileAdded: (application: ApplicationDetail, profile: FullProfile) => void;
  }

  let {
    message,
    application,
    profile,
    busy,
    isLast,
    canProceed,
    isLatestDocuments,
    onUndo,
    onRetry,
    onProceed,
    onAnswer,
    onOpenPanel,
    onGenerate,
    onProfileAdded
  }: Props = $props();

  let copied = $state(false);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;

  async function copyText() {
    try {
      await navigator.clipboard.writeText(message.text);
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
      {canProceed}
      {isLatestDocuments}
      {onUndo}
      {onRetry}
      {onProceed}
      {onAnswer}
      {onOpenPanel}
      {onGenerate}
      {onProfileAdded}
    />
  {/each}
{/snippet}

{#if message.role === 'user'}
  <div class="flex flex-col items-end gap-1" data-chat-message="user">
    {#if message.references.length}
      <div class="flex max-w-[85%] flex-wrap justify-end gap-1">
        {#each message.references as reference (reference.itemId)}
          <span
            class="border-border bg-muted text-muted-foreground max-w-full truncate rounded-md border px-2 py-0.5 text-[11px]"
            title={reference.text}
          >
            {reference.label}
          </span>
        {/each}
      </div>
    {/if}
    <div
      class="bg-primary text-primary-foreground max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 text-sm wrap-break-word whitespace-pre-wrap"
    >
      {message.text}
    </div>
    {#if message.status === 'interrupted'}
      <div class="text-muted-foreground flex items-center gap-1 text-[11px]">
        <span>Interrompido</span>
        {#if isLast}
          <span aria-hidden="true">·</span>
          <button
            type="button"
            class="text-foreground/80 hover:text-foreground inline-flex items-center gap-1 font-medium hover:underline disabled:pointer-events-none disabled:opacity-50"
            disabled={busy}
            onclick={onRetry}
          >
            <RotateCcw class="size-3" aria-hidden="true" />
            Enviar de novo
          </button>
        {/if}
      </div>
    {/if}
  </div>
{:else if message.role === 'note'}
  <div class="space-y-2 py-1" data-chat-message="note">
    {#if message.text}
      <p class="text-muted-foreground text-center text-xs">{message.text}</p>
    {/if}
    {@render cards()}
  </div>
{:else}
  <div class="group flex gap-2.5" data-chat-message="assistant">
    <span
      class="bg-primary/10 text-primary mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full"
      aria-hidden="true"
    >
      <Sparkles class="size-3.5" />
    </span>
    <div class="min-w-0 flex-1 space-y-2">
      {#if message.text}
        <p class="text-foreground text-sm leading-relaxed whitespace-pre-wrap">{message.text}</p>
      {/if}
      {@render cards()}
      {#if message.text}
        <Button
          variant="ghost"
          size="icon-sm"
          class="text-muted-foreground -my-1 -ml-1.5 size-7 transition-opacity focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
          aria-label={copied ? 'Copiado' : 'Copiar resposta'}
          title={copied ? 'Copiado' : 'Copiar resposta'}
          onclick={copyText}
        >
          {#if copied}
            <Check class="size-3.5" aria-hidden="true" />
          {:else}
            <Copy class="size-3.5" aria-hidden="true" />
          {/if}
        </Button>
      {/if}
    </div>
  </div>
{/if}
