<script lang="ts">
  import { onMount } from 'svelte';
  import { UserPlus } from '@lucide/svelte';
  import type { Invite, UserLimit } from '@vitfolio/shared';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import BudgetCards from '../features/admin/BudgetCards.svelte';
  import InviteDialog from '../features/admin/InviteDialog.svelte';
  import InviteRequests from '../features/admin/InviteRequests.svelte';
  import LimitDialog from '../features/admin/LimitDialog.svelte';
  import PendingInvites from '../features/admin/PendingInvites.svelte';
  import PeopleTable from '../features/admin/PeopleTable.svelte';
  import RemovedPeople from '../features/admin/RemovedPeople.svelte';
  import { AdminPanel } from '../features/admin/state/admin-panel.svelte.js';
  import PageHeader from '../layout/PageHeader.svelte';

  const panel = new AdminPanel();

  /** The open invite form, with the person when it invites someone again. */
  let inviting = $state<{ person?: Invite } | null>(null);
  let limiting = $state<Invite | null>(null);

  const defaultUsd = $derived(panel.settings?.defaultUserLimitUsd ?? null);

  async function saveLimit(person: Invite, limit: UserLimit) {
    if (await panel.setLimit(person, limit)) limiting = null;
  }

  onMount(() => void panel.load());
</script>

<div class="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
  <div class="space-y-8">
    <PageHeader
      title="Administração"
      description="Convide pessoas, acompanhe o gasto com IA e defina os limites."
    >
      {#snippet actions()}
        <Button
          class="rounded-xl px-4 py-2.5"
          disabled={!panel.settings}
          onclick={() => (inviting = {})}
        >
          <UserPlus class="size-4" aria-hidden="true" />
          Convidar pessoa
        </Button>
      {/snippet}
    </PageHeader>

    {#if panel.loadError}
      <ErrorAlert
        title="Não foi possível carregar"
        message={panel.loadError}
        onRetry={() => void panel.load()}
      />
    {:else if !panel.settings || !panel.invites}
      <div class="space-y-4" aria-busy="true" aria-label="Carregando a administração">
        <div class="grid gap-4 lg:grid-cols-2">
          <Skeleton class="h-64 rounded-xl motion-reduce:animate-none" />
          <Skeleton class="h-64 rounded-xl motion-reduce:animate-none" />
        </div>
        <Skeleton class="h-72 rounded-xl motion-reduce:animate-none" />
      </div>
    {:else}
      <div class="space-y-4">
        <BudgetCards {panel} settings={panel.settings} />

        {#if panel.requests.length > 0}
          <Card.Root>
            <Card.Header>
              <Card.Title><h2>Pedidos de convite ({panel.requests.length})</h2></Card.Title>
              <Card.Description>
                Pessoas que pediram acesso na página de apresentação.
              </Card.Description>
            </Card.Header>
            <Card.Content>
              <InviteRequests {panel} />
            </Card.Content>
          </Card.Root>
        {/if}

        <Card.Root>
          <Card.Header>
            <Card.Title><h2>Pessoas com acesso ({panel.people.length})</h2></Card.Title>
          </Card.Header>
          <Card.Content>
            {#if panel.people.length > 0}
              <PeopleTable {panel} {defaultUsd} onEditLimit={(person) => (limiting = person)} />
            {:else}
              <p class="text-muted-foreground text-sm">Ninguém entrou no app ainda.</p>
            {/if}
          </Card.Content>
        </Card.Root>

        {#if panel.pending.length > 0}
          <Card.Root>
            <Card.Header>
              <Card.Title><h2>Convites pendentes ({panel.pending.length})</h2></Card.Title>
              <Card.Description>Pessoas convidadas que ainda não entraram.</Card.Description>
            </Card.Header>
            <Card.Content>
              <PendingInvites {panel} {defaultUsd} onEditLimit={(person) => (limiting = person)} />
            </Card.Content>
          </Card.Root>
        {/if}

        {#if panel.removed.length > 0}
          <Card.Root>
            <Card.Header>
              <Card.Title><h2>Sem acesso ({panel.removed.length})</h2></Card.Title>
              <Card.Description>
                Os dados destas pessoas continuam guardados até você excluí-los.
              </Card.Description>
            </Card.Header>
            <Card.Content>
              <RemovedPeople {panel} onInviteAgain={(person) => (inviting = { person })} />
            </Card.Content>
          </Card.Root>
        {/if}
      </div>
    {/if}
  </div>
</div>

{#if inviting}
  <InviteDialog {panel} person={inviting.person} onClose={() => (inviting = null)} />
{/if}

{#if limiting}
  {@const person = limiting}
  <LimitDialog
    {person}
    {defaultUsd}
    saving={panel.saving}
    onSave={(limit) => void saveLimit(person, limit)}
    onClose={() => (limiting = null)}
  />
{/if}
