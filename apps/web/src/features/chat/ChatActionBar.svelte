<script lang="ts">
  import { FileDown, PencilLine, Play, Square } from '@lucide/svelte';
  import type { ModelChoice } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import ModelSelector from '../../components/ui/ModelSelector.svelte';
  import { needsAi, type ChatAction, type ChatActionId } from './chat-model.js';

  interface Props {
    actions: ChatAction[];
    /** A turn is running: the only action is "Parar". */
    running: boolean;
    /** Why the AI cannot run (missing API key or profile); null when it can. */
    blockedReason: string | null;
    model: ModelChoice;
    onModelChange: (model: ModelChoice) => void;
    onAction: (id: ChatActionId) => void;
    onStop: () => void;
  }

  let { actions, running, blockedReason, model, onModelChange, onAction, onStop }: Props = $props();

  let bar = $state<HTMLDivElement | null>(null);

  /** Only the main action of a step has an icon, so the row fits beside the model. */
  const ICONS: Partial<Record<ChatActionId, typeof Play>> = {
    continue: Play,
    write_draft: PencilLine,
    generate: FileDown
  };

  /** Gives the keyboard back to the button that opened a text field. */
  export function focusAction(id: ChatActionId) {
    bar?.querySelector<HTMLButtonElement>(`[data-chat-action="${id}"]`)?.focus();
  }
</script>

<div
  bind:this={bar}
  class="border-input bg-card dark:bg-muted grid grid-cols-2 items-center gap-2 rounded-[1.75rem] border p-3 shadow-[0_4px_20px_rgb(0_0_0/0.06)] sm:flex sm:flex-wrap"
  role="group"
  aria-label="O que fazer agora"
>
  {#if running}
    <Button
      variant="outline"
      class="h-9 min-w-0 rounded-full px-3 text-[13px] sm:px-3.5"
      onclick={onStop}
    >
      <Square class="size-3.5 fill-current" aria-hidden="true" />
      Parar
    </Button>
  {:else}
    {#each actions as action (action.id)}
      {@const Icon = ICONS[action.id]}
      <Button
        variant={action.primary ? 'default' : 'outline'}
        class="h-9 min-w-0 rounded-full px-3 text-[13px] sm:px-3.5"
        data-chat-action={action.id}
        disabled={Boolean(blockedReason) && needsAi(action.id)}
        onclick={() => onAction(action.id)}
      >
        {#if Icon}<Icon class="size-4" aria-hidden="true" />{/if}
        {action.label}
      </Button>
    {/each}
  {/if}
  <ModelSelector
    value={model}
    onchange={onModelChange}
    disabled={running}
    ariaLabel="Modelo e raciocínio da IA"
    class="text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-card ml-auto h-9 min-w-0 rounded-full border-0 bg-transparent px-3 text-[13px] shadow-none max-sm:col-start-2 max-sm:justify-self-end dark:bg-transparent"
  />
</div>
