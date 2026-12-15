<script lang="ts">
  import { Sparkles } from '@lucide/svelte';
  import type { ApplicationDetail, ChatMessage, FullProfile } from '@contrate-me/shared';
  import ChatCardView from './cards/ChatCardView.svelte';

  interface Props {
    message: ChatMessage;
    application: ApplicationDetail | null;
    profile: FullProfile | null;
    busy: boolean;
    isLast: boolean;
    canProceed: boolean;
    onUndo: (checkpointId: string) => void;
    onRetry: () => void;
    onProceed: () => void;
    onProfileAdded: (application: ApplicationDetail, profile: FullProfile) => void;
  }

  let {
    message,
    application,
    profile,
    busy,
    isLast,
    canProceed,
    onUndo,
    onRetry,
    onProceed,
    onProfileAdded
  }: Props = $props();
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
      {onUndo}
      {onRetry}
      {onProceed}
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
      <span class="text-muted-foreground text-[11px]">Interrompido</span>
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
  <div class="flex gap-2.5" data-chat-message="assistant">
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
    </div>
  </div>
{/if}
