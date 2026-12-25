<script lang="ts">
  import { Download, Ellipsis } from '@lucide/svelte';
  import {
    applicationPhase,
    applicationStage,
    nextActions,
    type ApplicationSummary
  } from '@vitfolio/shared';
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import { api } from '$lib/api/index.js';
  import { STAGE_PRESENTATION } from '../presentation.js';
  import { NEXT_ACTION_LABEL } from '../tracking/next-actions.js';
  import type { TrackingController } from '../tracking/tracking.svelte.js';

  interface Props {
    item: ApplicationSummary;
    tracking: TrackingController;
    onOpen: (id: string) => void;
    onDelete: (item: ApplicationSummary) => void;
    class?: string;
  }

  let { item, tracking, onOpen, onDelete, class: className }: Props = $props();

  const stage = $derived(applicationStage(item));
  /** The same action the overview asks for; a sent application only has one when it is due. */
  const next = $derived(nextActions([item], new Date())[0]);
  /** What is ready to be sent is one click away; the menu has both files at any stage. */
  const readyFile = $derived(
    stage !== 'ready'
      ? null
      : item.hasPdf
        ? { label: 'Baixar PDF', href: api.getPdfDownloadUrl(item.id) }
        : item.hasDocx
          ? { label: 'Baixar Word', href: api.getDocxDownloadUrl(item.id) }
          : null
  );
</script>

<div class={['flex items-center justify-end gap-2', className]}>
  {#if next}
    <Button
      variant="outline"
      size="sm"
      class="max-md:flex-1"
      disabled={tracking.isSaving(item.id)}
      onclick={() => tracking.run(next)}
    >
      {NEXT_ACTION_LABEL[next.kind]}
    </Button>
  {:else if applicationPhase(item) === 'preparation'}
    <Button variant="outline" size="sm" class="max-md:flex-1" onclick={() => onOpen(item.id)}>
      {STAGE_PRESENTATION[stage].ctaLabel}
    </Button>
  {/if}
  {#if readyFile}
    <Button
      variant="ghost"
      size="icon-sm"
      href={readyFile.href}
      aria-label={`${readyFile.label}: ${item.jobTitle}`}
      title={readyFile.label}
    >
      <Download class="size-4" aria-hidden="true" />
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
