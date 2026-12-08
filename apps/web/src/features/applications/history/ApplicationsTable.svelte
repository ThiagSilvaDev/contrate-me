<script lang="ts">
  import { ArrowDown, ArrowUp, ArrowUpDown } from '@lucide/svelte';
  import type { ApplicationSummary, ApplicationTrackingStatus } from '@contrate-me/shared';
  import * as Table from '$lib/components/ui/table/index.js';
  import ApplicationRow from './ApplicationRow.svelte';
  import {
    sortApplications,
    type ApplicationSort,
    type ApplicationSortKey
  } from './application-status.js';

  interface Props {
    /** `preparation` rows carry their next step; `sent` rows are driven by the status menu. */
    variant: 'preparation' | 'sent';
    caption: string;
    items: readonly ApplicationSummary[];
    onOpen: (id: string) => void;
    onTrack: (id: string, status: ApplicationTrackingStatus) => Promise<void>;
    onDelete: (item: ApplicationSummary) => void;
  }

  let { variant, caption, items, onOpen, onTrack, onDelete }: Props = $props();

  type Column = { key: ApplicationSortKey | null; label: string; hidden?: boolean };

  const defaultSort = $derived<ApplicationSort>({
    key: variant === 'sent' ? 'submittedAt' : 'updatedAt',
    direction: 'desc'
  });
  let chosenSort = $state<ApplicationSort | null>(null);
  const sort = $derived(chosenSort ?? defaultSort);
  const sortedItems = $derived(sortApplications(items, sort));

  const columns = $derived<Column[]>([
    { key: null, label: 'Vaga' },
    { key: null, label: 'Status' },
    { key: 'matchScore', label: 'Aderência' },
    variant === 'sent'
      ? { key: 'submittedAt', label: 'Enviada em' }
      : { key: 'updatedAt', label: 'Atualizada' },
    { key: null, label: 'Ações', hidden: variant === 'sent' }
  ]);

  function toggleSort(key: ApplicationSortKey) {
    if (sort.key === key) {
      chosenSort = { key, direction: sort.direction === 'asc' ? 'desc' : 'asc' };
      return;
    }
    // Score and dates all start with the highest/most recent first.
    chosenSort = { key, direction: 'desc' };
  }

  function ariaSort(key: ApplicationSortKey | null) {
    if (!key || sort.key !== key) return undefined;
    return sort.direction === 'asc' ? 'ascending' : 'descending';
  }
</script>

<div class="border-border bg-card rounded-xl border">
  <Table.Root>
    <Table.Caption class="sr-only">{caption}</Table.Caption>
    <Table.Header>
      <Table.Row class="hover:bg-transparent">
        {#each columns as column (column.label)}
          <Table.Head
            aria-sort={ariaSort(column.key)}
            class={column.label === 'Ações' ? 'text-right' : ''}
          >
            {#if column.hidden}
              <span class="sr-only">{column.label}</span>
            {:else if column.key}
              {@const key = column.key}
              <button
                type="button"
                onclick={() => toggleSort(key)}
                class="hover:text-primary -mx-1 inline-flex items-center gap-1 rounded px-1"
              >
                {column.label}
                {#if sort.key !== key}
                  <ArrowUpDown class="text-muted-foreground size-3.5" aria-hidden="true" />
                {:else if sort.direction === 'asc'}
                  <ArrowUp class="size-3.5" aria-hidden="true" />
                {:else}
                  <ArrowDown class="size-3.5" aria-hidden="true" />
                {/if}
              </button>
            {:else}
              {column.label}
            {/if}
          </Table.Head>
        {/each}
      </Table.Row>
    </Table.Header>
    <Table.Body>
      {#each sortedItems as item (item.id)}
        <ApplicationRow {item} {variant} {onOpen} {onTrack} {onDelete} />
      {/each}
    </Table.Body>
  </Table.Root>
</div>
