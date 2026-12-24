<script lang="ts">
  import { TriangleExclamationPoint, Trash } from '@lucide/svelte';
  import * as AlertDialog from '$lib/components/ui/alert-dialog/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { cn } from '$lib/utils.js';

  const isOpen = $derived(Boolean(confirmDialog.current));

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && confirmDialog.current) {
      confirmDialog.cancel();
    }
  }
</script>

<!-- Alert dialogs stack above the other dialogs: the question is often about one of them. -->
<AlertDialog.Root open={isOpen} onOpenChange={handleOpenChange}>
  <AlertDialog.Content
    class="border-border bg-card text-card-foreground max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] gap-0 overflow-auto rounded-2xl border p-0 shadow-xl ring-0 sm:max-w-md"
  >
    {#if confirmDialog.current}
      {@const dialog = confirmDialog.current}
      <div
        class={cn(
          'rounded-t-2xl px-6 py-4',
          dialog.variant === 'danger' && 'bg-danger text-danger-foreground',
          dialog.variant === 'warning' && 'bg-warning text-warning-foreground',
          dialog.variant === 'primary' && 'bg-primary text-primary-foreground'
        )}
      >
        <AlertDialog.Title class="text-base font-semibold">
          {dialog.title}
        </AlertDialog.Title>
      </div>

      <div class="p-6">
        <AlertDialog.Description class="text-muted-foreground text-sm leading-relaxed">
          {dialog.message}
        </AlertDialog.Description>

        <div class="mt-6 flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" size="sm" onclick={() => confirmDialog.cancel()}>
            {dialog.cancelLabel}
          </Button>
          <Button
            size="sm"
            variant={dialog.variant === 'danger' ? 'destructive' : 'default'}
            onclick={() => confirmDialog.confirm()}
            class={cn(
              dialog.variant === 'warning' &&
                'bg-warning text-warning-foreground hover:bg-warning/90'
            )}
          >
            {#if dialog.variant === 'danger'}
              <Trash class="size-3.5" aria-hidden="true" />
            {:else if dialog.variant === 'warning'}
              <TriangleExclamationPoint class="size-3.5" aria-hidden="true" />
            {/if}
            {dialog.confirmLabel}
          </Button>
        </div>
      </div>
    {/if}
  </AlertDialog.Content>
</AlertDialog.Root>
