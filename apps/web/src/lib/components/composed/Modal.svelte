<script lang="ts">
  import type { Snippet } from 'svelte';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { cn } from '$lib/utils.js';

  type ModalMaxWidth = 'max-w-md' | 'max-w-lg' | 'max-w-2xl';

  const MAX_WIDTH_CLASS: Record<ModalMaxWidth, string> = {
    'max-w-md': 'sm:max-w-md',
    'max-w-lg': 'sm:max-w-lg',
    'max-w-2xl': 'sm:max-w-2xl'
  };

  interface Props {
    open: boolean;
    onClose: () => void;
    disabled?: boolean;
    titleId?: string;
    maxWidthClass?: ModalMaxWidth;
    scrollable?: boolean;
    children: Snippet;
  }

  let {
    open,
    onClose,
    disabled = false,
    titleId,
    maxWidthClass = 'max-w-lg',
    scrollable = false,
    children
  }: Props = $props();

  /** Only asks to close: the owner may first confirm, and the modal stays until `open` changes. */
  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && !disabled) {
      onClose();
    }
  }
</script>

<Dialog.Root bind:open={() => open, handleOpenChange}>
  <Dialog.Content
    showCloseButton={false}
    aria-labelledby={titleId}
    escapeKeydownBehavior={disabled ? 'ignore' : 'close'}
    interactOutsideBehavior={disabled ? 'ignore' : 'close'}
    class={cn(
      'border-border bg-card text-card-foreground w-[calc(100%-2rem)] gap-0 rounded-2xl border p-0 shadow-xl ring-0',
      MAX_WIDTH_CLASS[maxWidthClass],
      scrollable ? 'flex max-h-[90vh] flex-col overflow-hidden' : 'overflow-visible'
    )}
  >
    {#if open}
      {@render children()}
    {/if}
  </Dialog.Content>
</Dialog.Root>
