<script lang="ts">
  import { formatShortDate } from '$lib/format.js';
  import { Ellipsis } from '@lucide/svelte';
  import {
    applicationStage,
    MATCH_TIER_THRESHOLDS,
    type ApplicationSummary,
    type ApplicationTrackingStatus
  } from '@contrate-me/shared';
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import * as Table from '$lib/components/ui/table/index.js';
  import { api } from '../../../lib/api/index.js';
  import ApplicationStatusMenu from '../ApplicationStatusMenu.svelte';
  import { formatRelativeTime } from './application-status.js';
  import { getMatchPresentation, STAGE_PRESENTATION } from '../presentation.js';

  interface Props {
    variant: 'preparation' | 'sent';
    item: ApplicationSummary;
    onOpen: (id: string) => void;
    onTrack: (id: string, status: ApplicationTrackingStatus) => Promise<void>;
    onDelete: (item: ApplicationSummary) => void;
  }

  let { variant, item, onOpen, onDelete, onTrack }: Props = $props();

  let trackingBusy = $state(false);

  async function track(status: ApplicationTrackingStatus) {
    if (trackingBusy) return;
    trackingBusy = true;
    try {
      await onTrack(item.id, status);
    } finally {
      trackingBusy = false;
    }
  }

  const stage = $derived(applicationStage(item));
  const presentation = $derived(STAGE_PRESENTATION[stage]);
  const canMarkSent = $derived(stage === 'ready');
  // Every row in preparation has a next step; once sent, the status menu drives tracking.
  const showPrimaryAction = $derived(variant === 'preparation');
  const dateLabel = $derived(variant === 'sent' ? item.tracking.submittedAt : item.updatedAt);

  // Controls inside the row keep their own behaviour; the title button already calls onOpen.
  const ROW_CLICK_IGNORE =
    'button, a, input, select, textarea, [role^="menuitem"], [data-row-click-ignore]';

  function handleRowClick(event: MouseEvent & { currentTarget: HTMLTableRowElement }) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    const row = event.currentTarget;
    const interactive = event.target instanceof Element && event.target.closest(ROW_CLICK_IGNORE);
    if (interactive && interactive !== row && row.contains(interactive)) return;
    if (window.getSelection()?.toString()) return;
    onOpen(item.id);
  }
</script>

<!-- The title button is the keyboard and screen-reader entry point; the row click is a pointer shortcut. -->
<Table.Row class="hover:bg-muted cursor-pointer" onclick={handleRowClick}>
  <Table.Cell class="max-w-md min-w-56 whitespace-normal">
    <button
      type="button"
      onclick={() => onOpen(item.id)}
      class="hover:text-primary line-clamp-2 block w-full text-left font-semibold break-words underline-offset-2 hover:underline"
      title={item.jobTitle}
    >
      {item.jobTitle}
    </button>
    {#if item.companyName}
      <p
        class="text-muted-foreground mt-0.5 line-clamp-1 text-xs break-words"
        title={item.companyName}
      >
        {item.companyName}
      </p>
    {/if}
  </Table.Cell>
  <Table.Cell>
    <ApplicationStatusMenu {item} onTrack={(status) => onTrack(item.id, status)} />
  </Table.Cell>
  <Table.Cell>
    {#if item.matchScore !== null}
      {@const match = getMatchPresentation(item.matchScore)}
      <div
        class="bg-muted relative h-5 w-20 overflow-hidden rounded-full"
        role="progressbar"
        title={`${item.matchScore}% · ${match.label}`}
        aria-label={`Aderência: ${match.label}`}
        aria-valuenow={item.matchScore}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          class={`flex h-full items-center justify-end rounded-full pr-2 text-[11px] font-medium tabular-nums ${match.tone.bar} ${match.tone.onFill}`}
          style:width={`${item.matchScore}%`}
        >
          {#if item.matchScore >= MATCH_TIER_THRESHOLDS.good}{item.matchScore}%{/if}
        </div>
      </div>
    {:else}
      <div
        class="border-muted-foreground/40 text-muted-foreground flex h-5 w-20 items-center justify-center rounded-full border border-dashed text-[11px] whitespace-nowrap"
        role="img"
        aria-label="Aderência não calculada"
      >
        Não calculada
      </div>
    {/if}
  </Table.Cell>
  <Table.Cell class="text-muted-foreground whitespace-nowrap">
    {#if dateLabel}
      <time datetime={dateLabel} title={formatShortDate(dateLabel)}>
        {formatRelativeTime(dateLabel)}
      </time>
    {:else}
      <span aria-label="Data não registrada">—</span>
    {/if}
  </Table.Cell>
  <Table.Cell>
    <div class="flex items-center justify-end gap-2">
      {#if showPrimaryAction}
        <Button
          variant="outline"
          size="sm"
          disabled={canMarkSent && trackingBusy}
          onclick={() => (canMarkSent ? track('submitted') : onOpen(item.id))}
        >
          {canMarkSent ? 'Marcar como enviada' : presentation.ctaLabel}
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
          <DropdownMenu.Item variant="destructive" onSelect={() => onDelete(item)}>
            Excluir candidatura
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  </Table.Cell>
</Table.Row>
