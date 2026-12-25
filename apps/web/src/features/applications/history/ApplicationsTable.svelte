<script lang="ts">
  import { ArrowDown, ArrowUp, ArrowUpDown } from '@lucide/svelte';
  import type { ApplicationSource, ApplicationSummary } from '@vitfolio/shared';
  import * as Select from '$lib/components/ui/select/index.js';
  import * as Table from '$lib/components/ui/table/index.js';
  import { IsMobile } from '$lib/hooks/is-mobile.svelte.js';
  import type { TrackingController } from '../tracking/tracking.svelte.js';
  import ApplicationCard from './ApplicationCard.svelte';
  import ApplicationRow from './ApplicationRow.svelte';
  import {
    sortApplications,
    type ApplicationSort,
    type ApplicationSortKey
  } from './application-status.js';

  interface Props {
    /** What the date column shows: the last change to a résumé, or when it was sent. */
    variant: 'preparation' | 'sent';
    caption: string;
    items: readonly ApplicationSummary[];
    /** The order the person picked; null for the usual one of the list. */
    chosenSort: ApplicationSort | null;
    tracking: TrackingController;
    onOpen: (id: string) => void;
    onSource: (id: string, source: ApplicationSource | null) => Promise<void>;
    onDelete: (item: ApplicationSummary) => void;
  }

  let {
    variant,
    caption,
    items,
    chosenSort = $bindable(),
    tracking,
    onOpen,
    onSource,
    onDelete
  }: Props = $props();

  const isMobile = new IsMobile();

  type Column = { key: ApplicationSortKey | null; label: string };

  const defaultSort = $derived<ApplicationSort>({
    key: variant === 'sent' ? 'submittedAt' : 'updatedAt',
    direction: 'desc'
  });
  /** A choice by date keeps its direction in the other list, but follows the date shown there. */
  const sort = $derived<ApplicationSort>(
    chosenSort && chosenSort.key !== 'matchScore'
      ? { key: defaultSort.key, direction: chosenSort.direction }
      : (chosenSort ?? defaultSort)
  );
  const sortedItems = $derived(sortApplications(items, sort));

  const columns = $derived<Column[]>([
    { key: null, label: 'Vaga' },
    { key: null, label: 'Status' },
    { key: 'matchScore', label: 'Aderência' },
    variant === 'sent'
      ? { key: 'submittedAt', label: 'Enviada em' }
      : { key: 'updatedAt', label: 'Atualizada' },
    { key: null, label: 'Ações' }
  ]);

  /** The table sorts by its headers; the cards of a phone have none, so a menu does it. */
  const sortOptions = $derived<{ value: string; label: string; sort: ApplicationSort }[]>([
    {
      value: 'newest',
      label: variant === 'sent' ? 'Envio mais recente' : 'Mais recentes',
      sort: defaultSort
    },
    {
      value: 'oldest',
      label: variant === 'sent' ? 'Envio mais antigo' : 'Mais antigas',
      sort: { key: defaultSort.key, direction: 'asc' }
    },
    { value: 'best', label: 'Maior aderência', sort: { key: 'matchScore', direction: 'desc' } },
    { value: 'worst', label: 'Menor aderência', sort: { key: 'matchScore', direction: 'asc' } }
  ]);
  const sortOption = $derived(
    sortOptions.find(
      (option) => option.sort.key === sort.key && option.sort.direction === sort.direction
    ) ?? sortOptions[0]
  );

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

{#if isMobile.current}
  {#if items.length > 1}
    <div class="mb-3 flex items-center justify-end gap-2">
      <span id="sort-label" class="text-muted-foreground text-xs">Ordenar por</span>
      <Select.Root
        type="single"
        value={sortOption.value}
        onValueChange={(value) =>
          (chosenSort = sortOptions.find((option) => option.value === value)?.sort ?? null)}
      >
        <Select.Trigger size="sm" class="bg-card" aria-labelledby="sort-label sort-value">
          <span id="sort-value">{sortOption.label}</span>
        </Select.Trigger>
        <Select.Content align="end">
          {#each sortOptions as option (option.value)}
            <Select.Item value={option.value} label={option.label} />
          {/each}
        </Select.Content>
      </Select.Root>
    </div>
  {/if}
  <ul class="panel divide-border divide-y" aria-label={caption}>
    {#each sortedItems as item (item.id)}
      <ApplicationCard {item} {variant} {tracking} {onOpen} {onSource} {onDelete} />
    {/each}
  </ul>
{:else}
  <div class="panel overflow-hidden [&_:is(td,th):first-child]:pl-5 [&_:is(td,th):last-child]:pr-4">
    <Table.Root>
      <Table.Caption class="sr-only">{caption}</Table.Caption>
      <Table.Header>
        <Table.Row class="hover:bg-transparent">
          {#each columns as column (column.label)}
            <Table.Head
              aria-sort={ariaSort(column.key)}
              class={column.label === 'Ações' ? 'text-right' : ''}
            >
              {#if column.key}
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
          <ApplicationRow {item} {variant} {tracking} {onOpen} {onSource} {onDelete} />
        {/each}
      </Table.Body>
    </Table.Root>
  </div>
{/if}
