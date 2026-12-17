<script lang="ts">
  import { untrack } from 'svelte';
  import { ChevronLeft, ChevronRight } from '@lucide/svelte';
  import type { ChatCheckpoint, PlanChange } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { api } from '../../../lib/api/index.js';
  import PlanChangeView from '../cards/PlanChangeView.svelte';
  import { changeScopeLabel, pluralChanges } from '../state/chat-model.js';
  import { formatVersionTime, stepVersion } from './version-compare.js';

  interface Props {
    open: boolean;
    applicationId: string;
    /** Oldest first; the last one is the current version. */
    checkpoints: ChatCheckpoint[];
    /** The version the comparison opens with. */
    fromId: string;
    onRestore?: (checkpoint: ChatCheckpoint) => void;
  }

  let { open = $bindable(), applicationId, checkpoints, fromId, onRestore }: Props = $props();

  let left = $state('');
  let right = $state('');
  /** What the last answered comparison found; it stays, dimmed, while the next one loads. */
  let changes = $state.raw<PlanChange[] | null>(null);
  let error = $state('');
  let loading = $state(false);
  let attempt = $state(0);

  const currentId = $derived(checkpoints.at(-1)?.id ?? '');
  const leftVersion = $derived(checkpoints.find(({ id }) => id === left) ?? null);
  const rightVersion = $derived(checkpoints.find(({ id }) => id === right) ?? null);
  const previousId = $derived(stepVersion(checkpoints, left, right, -1));
  const nextId = $derived(stepVersion(checkpoints, left, right, 1));

  // Every opening starts from the chosen version against the current one.
  $effect(() => {
    if (!open) return;
    const from = fromId;
    untrack(() => {
      left = from;
      right = currentId;
      changes = null;
    });
  });

  $effect(() => {
    void attempt;
    const [id, from, to] = [applicationId, left, right];
    if (!open || !from || !to) return;
    error = '';
    if (from === to) {
      changes = [];
      loading = false;
      return;
    }
    // An answer that arrives after the selection changed is dropped.
    let current = true;
    loading = true;
    api
      .compareVersions(id, from, to)
      .then((result) => {
        if (current) changes = result.changes;
      })
      .catch((err: unknown) => {
        if (!current) return;
        changes = null;
        error = err instanceof Error ? err.message : 'Tente de novo.';
      })
      .finally(() => {
        if (current) loading = false;
      });
    return () => (current = false);
  });

  const describe = (version: ChatCheckpoint) =>
    `${version.label} · ${version.id === currentId ? 'atual' : formatVersionTime(version.createdAt)}`;
</script>

{#snippet versionSelect(
  label: string,
  version: ChatCheckpoint | null,
  choose: (id: string) => void
)}
  <Select.Root
    type="single"
    value={version?.id ?? ''}
    onValueChange={(next) => {
      if (next) choose(next);
    }}
  >
    <Select.Trigger
      class="w-full min-w-0"
      aria-label={`${label}: ${version ? describe(version) : 'escolha uma versão'}`}
      title={version ? describe(version) : undefined}
    >
      <span class="min-w-0 truncate">{version ? describe(version) : 'Escolha uma versão'}</span>
    </Select.Trigger>
    <Select.Content class="max-w-[calc(100vw-2rem)]">
      {#each [...checkpoints].reverse() as option (option.id)}
        <Select.Item value={option.id} label={describe(option)}>
          <span class="max-w-96 truncate" title={describe(option)}>{describe(option)}</span>
        </Select.Item>
      {/each}
    </Select.Content>
  </Select.Root>
{/snippet}

<Dialog.Root bind:open>
  <Dialog.Content
    class="h-[min(44rem,calc(100dvh-2rem))] grid-rows-[auto_auto_minmax(0,1fr)_auto] sm:max-w-2xl"
  >
    <Dialog.Header class="pr-8">
      <Dialog.Title>Comparar versões</Dialog.Title>
      <Dialog.Description>O que muda da versão escolhida para a outra.</Dialog.Description>
    </Dialog.Header>

    <div class="grid min-w-0 gap-3 sm:grid-cols-2">
      <div class="min-w-0 space-y-1">
        <p class="text-muted-foreground text-xs font-medium" aria-hidden="true">Versão</p>
        <div class="flex min-w-0 items-center gap-1">
          <Button
            size="icon"
            variant="outline"
            aria-label="Versão anterior"
            title="Versão anterior"
            disabled={!previousId}
            onclick={() => previousId && (left = previousId)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <div class="min-w-0 flex-1">
            {@render versionSelect('Versão', leftVersion, (id) => (left = id))}
          </div>
          <Button
            size="icon"
            variant="outline"
            aria-label="Próxima versão"
            title="Próxima versão"
            disabled={!nextId}
            onclick={() => nextId && (left = nextId)}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div class="min-w-0 space-y-1">
        <p class="text-muted-foreground text-xs font-medium" aria-hidden="true">Comparar com</p>
        {@render versionSelect('Comparar com', rightVersion, (id) => (right = id))}
      </div>
    </div>

    <div class="border-border min-h-0 overflow-y-auto border-t pt-3" aria-busy={loading}>
      <p class="sr-only" role="status">
        {loading ? 'Comparando…' : changes?.length ? pluralChanges(changes.length) : ''}
      </p>
      {#if error}
        <ErrorAlert
          title="Não foi possível comparar as versões."
          message={error}
          onRetry={() => attempt++}
        />
      {:else if !changes}
        <div class="space-y-3" aria-hidden="true">
          <Skeleton class="h-4 w-1/3" />
          <Skeleton class="h-16 w-full" />
          <Skeleton class="h-16 w-full" />
        </div>
      {:else}
        <div class={['transition-opacity', loading && 'opacity-50']}>
          {#if !changes.length}
            <p class="text-muted-foreground py-8 text-center text-sm">
              As duas versões são iguais.
            </p>
          {:else}
            <p class="text-foreground text-sm font-medium">{pluralChanges(changes.length)}</p>
            <ul class="divide-border divide-y">
              {#each changes as change, index (index)}
                {@const scope = changeScopeLabel(change)}
                <li class="space-y-1 py-3">
                  <p class="text-muted-foreground text-xs font-medium wrap-anywhere">
                    {change.label}{change.scope === 'selection' || scope === change.label
                      ? ''
                      : `, ${scope.toLowerCase()}`}
                  </p>
                  <PlanChangeView {change} />
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>Fechar</Button>
      {#if onRestore && leftVersion && left !== currentId}
        {@const version = leftVersion}
        <Button
          onclick={() => {
            open = false;
            onRestore(version);
          }}
        >
          Restaurar a versão escolhida
        </Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
