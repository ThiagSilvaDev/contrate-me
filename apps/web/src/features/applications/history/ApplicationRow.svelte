<script lang="ts">
  import { formatShortDate } from '$lib/format.js';
  import type { ApplicationSummary, ApplicationTrackingStatus } from '@contrate-me/shared';
  import * as Table from '$lib/components/ui/table/index.js';
  import ApplicationStatusMenu from '../ApplicationStatusMenu.svelte';
  import MatchMeter from '../MatchMeter.svelte';
  import ApplicationActions from './ApplicationActions.svelte';
  import { formatRelativeTime } from './application-status.js';

  interface Props {
    variant: 'preparation' | 'sent';
    item: ApplicationSummary;
    onOpen: (id: string) => void;
    onTrack: (id: string, status: ApplicationTrackingStatus) => Promise<void>;
    onDelete: (item: ApplicationSummary) => void;
  }

  let { variant, item, onOpen, onDelete, onTrack }: Props = $props();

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
<Table.Row class="hover:bg-muted/60 cursor-pointer" onclick={handleRowClick}>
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
    <MatchMeter score={item.matchScore} />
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
    <ApplicationActions {variant} {item} {onOpen} {onTrack} {onDelete} />
  </Table.Cell>
</Table.Row>
