<script lang="ts">
  import { Ellipsis } from '@lucide/svelte';
  import {
    applicationStage,
    type ApplicationSummary,
    type ApplicationTrackingStatus
  } from '@contrate-me/shared';
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import { api } from '$lib/api/index.js';
  import { STAGE_PRESENTATION } from '../presentation.js';

  interface Props {
    variant: 'preparation' | 'sent';
    item: ApplicationSummary;
    onOpen: (id: string) => void;
    onTrack: (id: string, status: ApplicationTrackingStatus) => Promise<void>;
    onDelete: (item: ApplicationSummary) => void;
    class?: string;
  }

  let { variant, item, onOpen, onTrack, onDelete, class: className }: Props = $props();

  let trackingBusy = $state(false);

  const stage = $derived(applicationStage(item));
  const canMarkSent = $derived(stage === 'ready');
  // Every row in preparation has a next step; once sent, the status menu drives tracking.
  const showPrimaryAction = $derived(variant === 'preparation');

  async function markSent() {
    if (trackingBusy) return;
    trackingBusy = true;
    try {
      await onTrack(item.id, 'submitted');
    } finally {
      trackingBusy = false;
    }
  }
</script>

<div class={['flex items-center justify-end gap-2', className]}>
  {#if showPrimaryAction}
    <Button
      variant="outline"
      size="sm"
      class="max-md:flex-1"
      disabled={canMarkSent && trackingBusy}
      onclick={() => (canMarkSent ? void markSent() : onOpen(item.id))}
    >
      {canMarkSent ? 'Marcar como enviada' : STAGE_PRESENTATION[stage].ctaLabel}
    </Button>
  {/if}

  <DropdownMenu.Root>
    <DropdownMenu.Trigger
      class={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
      aria-label={`Mais ações para ${item.jobTitle}`}
    >
      <Ellipsis class="size-4" aria-hidden="true" />
    </DropdownMenu.Trigger>
    <DropdownMenu.Content align="end" class="w-auto min-w-44">
      {#if item.hasDocx}
        <DropdownMenu.Item>
          {#snippet child({ props })}
            <a {...props} href={api.getDocxDownloadUrl(item.id)}>Baixar Word</a>
          {/snippet}
        </DropdownMenu.Item>
      {/if}
      {#if item.hasPdf}
        <DropdownMenu.Item>
          {#snippet child({ props })}
            <a {...props} href={api.getPdfDownloadUrl(item.id)}>Baixar PDF</a>
          {/snippet}
        </DropdownMenu.Item>
      {/if}
      {#if item.hasDocx || item.hasPdf}
        <DropdownMenu.Separator />
      {/if}
      <DropdownMenu.Item variant="destructive" onSelect={() => onDelete(item)}>
        Excluir candidatura
      </DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Root>
</div>
