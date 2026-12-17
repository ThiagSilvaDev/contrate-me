<script lang="ts">
  import { Download, FileDown, PencilLine, Play, Square } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { needsAi, type ChatAction, type ChatActionId } from '../state/chat-model.js';

  interface Props {
    actions: ChatAction[];
    /** A turn is running: the only action is "Parar". */
    running: boolean;
    /** Why the AI cannot run (missing API key or profile); null when it can. */
    blockedReason: string | null;
    onAction: (id: ChatActionId) => void;
    onStop: () => void;
  }

  let { actions, running, blockedReason, onAction, onStop }: Props = $props();

  let bar = $state<HTMLDivElement | null>(null);

  /** Only the main action of a step has an icon. */
  const ICONS: Partial<Record<ChatActionId, typeof Play>> = {
    continue: Play,
    write_draft: PencilLine,
    generate: FileDown,
    download: Download
  };

  /** Gives the keyboard back to an action, or to the first one when it is gone. */
  export function focusAction(id?: ChatActionId) {
    const button =
      (id && bar?.querySelector<HTMLButtonElement>(`[data-chat-action="${id}"]`)) ||
      bar?.querySelector<HTMLButtonElement>('[data-chat-action]:not(:disabled)');
    button?.focus();
  }
</script>

<div
  bind:this={bar}
  class="border-border bg-card grid grid-cols-2 items-center gap-2 rounded-xl border p-2 shadow-xs sm:flex sm:flex-wrap sm:justify-center"
  role="group"
  aria-label="O que fazer agora"
>
  {#if running}
    <Button variant="outline" class="h-9 min-w-0 px-3 text-[13px]" onclick={onStop}>
      <Square class="size-3.5 fill-current" aria-hidden="true" />
      Parar
    </Button>
  {:else}
    {#each actions as action (action.id)}
      {@const Icon = action.primary ? ICONS[action.id] : undefined}
      <Button
        variant={action.primary ? 'default' : 'ghost'}
        class="h-9 min-w-0 px-3 text-[13px]"
        data-chat-action={action.id}
        disabled={Boolean(blockedReason) && needsAi(action.id)}
        onclick={() => onAction(action.id)}
      >
        {#if Icon}<Icon class="size-4" aria-hidden="true" />{/if}
        {action.label}
      </Button>
    {/each}
  {/if}
</div>
