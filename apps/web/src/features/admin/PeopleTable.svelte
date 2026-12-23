<script lang="ts">
  import { Ellipsis, Pencil } from '@lucide/svelte';
  import { MICROS_PER_USD, type Invite } from '@contrate-me/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import * as Table from '$lib/components/ui/table/index.js';
  import { session } from '$lib/session.svelte.js';
  import { BUDGET_BAR_CLASS, budgetProgress } from '../settings/general/usage-format.js';
  import { lastSeenLabel, limitLabel, limitUsd, ROLE_LABELS, spendLabel } from './people.js';
  import type { AdminPanel } from './state/admin-panel.svelte.js';

  interface Props {
    panel: AdminPanel;
    defaultUsd: number | null;
    onEditLimit: (person: Invite) => void;
  }

  let { panel, defaultUsd, onEditLimit }: Props = $props();
</script>

<Table.Root>
  <Table.Header>
    <Table.Row>
      <Table.Head>Pessoa</Table.Head>
      <Table.Head class="hidden sm:table-cell">Último acesso</Table.Head>
      <Table.Head>Gasto do mês</Table.Head>
      <Table.Head class="w-10"><span class="sr-only">Ações</span></Table.Head>
    </Table.Row>
  </Table.Header>
  <Table.Body>
    {#each panel.people as person (person.id)}
      {@const max = limitUsd(person.limit, defaultUsd)}
      {@const progress = budgetProgress(person.monthSpentUsd * MICROS_PER_USD, max)}
      <Table.Row>
        <Table.Cell class="max-w-32 sm:max-w-72">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p
              class="text-foreground max-w-full truncate font-medium"
              title={person.name || person.email}
            >
              {person.name || person.email}
            </p>
            {#if person.email === session.user?.email}
              <Badge variant="outline">Você</Badge>
            {/if}
            {#if person.role === 'admin'}
              <Badge variant="secondary">{ROLE_LABELS.admin}</Badge>
            {/if}
          </div>
          {#if person.name}
            <p class="text-muted-foreground truncate text-xs" title={person.email}>
              {person.email}
            </p>
          {/if}
        </Table.Cell>
        <Table.Cell class="text-muted-foreground hidden sm:table-cell">
          {lastSeenLabel(person.lastSeenAt)}
        </Table.Cell>
        <Table.Cell>
          <button
            type="button"
            class="hover:bg-muted focus-visible:ring-ring/50 group/limit -mx-2 w-32 rounded-lg px-2 py-1.5 text-left outline-none focus-visible:ring-[3px] sm:w-48"
            title="Mudar limite"
            disabled={panel.saving}
            onclick={() => onEditLimit(person)}
          >
            <span class="sr-only">Mudar o limite de {person.email}:</span>
            <span
              class={[
                'block text-sm tabular-nums',
                progress.level === 'exceeded' && 'text-danger font-medium',
                progress.level === 'warning' && 'text-warning font-medium'
              ]}
            >
              {spendLabel(person.monthSpentUsd, max)}
            </span>
            {#if max !== null}
              <Progress
                value={progress.percent}
                class={['my-1 h-1.5', BUDGET_BAR_CLASS[progress.level]]}
                aria-hidden="true"
              />
            {/if}
            <span
              class="text-muted-foreground group-hover/limit:text-foreground flex items-center gap-1 text-xs"
            >
              {person.limit.kind === 'custom'
                ? 'Limite próprio'
                : limitLabel(person.limit, defaultUsd)}
              <Pencil class="size-3 shrink-0" aria-hidden="true" />
            </span>
          </button>
        </Table.Cell>
        <Table.Cell class="text-right">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger
              aria-label={`Ações para ${person.email}`}
              disabled={panel.saving}
              class="hover:bg-muted text-muted-foreground inline-flex size-8 items-center justify-center rounded-lg"
            >
              <Ellipsis class="size-4" aria-hidden="true" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" class="min-w-48">
              <DropdownMenu.Item onSelect={() => onEditLimit(person)}>
                Mudar limite
              </DropdownMenu.Item>
              {#if !person.protected}
                <DropdownMenu.Item
                  onSelect={() =>
                    void panel.setRole(person, person.role === 'admin' ? 'member' : 'admin')}
                >
                  {person.role === 'admin' ? 'Tornar membro' : 'Tornar admin'}
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item
                  variant="destructive"
                  onSelect={() => void panel.removeAccess(person)}
                >
                  Remover acesso
                </DropdownMenu.Item>
              {/if}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </Table.Cell>
      </Table.Row>
    {/each}
  </Table.Body>
</Table.Root>
