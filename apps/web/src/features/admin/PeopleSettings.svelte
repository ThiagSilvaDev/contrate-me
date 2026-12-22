<script lang="ts">
  import { onMount } from 'svelte';
  import { Ellipsis, UserPlus } from '@lucide/svelte';
  import { MICROS_PER_USD, type Invite, type UserLimit, type UserRole } from '@contrate-me/shared';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import * as Table from '$lib/components/ui/table/index.js';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { session } from '$lib/session.svelte.js';
  import { toast } from '$lib/toast.svelte.js';
  import { budgetProgress, formatMicrosUsd } from '../settings/general/usage-format.js';
  import LimitDialog from './LimitDialog.svelte';
  import { limitLabel, limitUsd, ROLE_LABELS, sortPeople, STATUS_LABELS } from './people.js';

  let invites = $state<Invite[] | null>(null);
  let defaultUsd = $state<number | null>(null);
  let loadError = $state('');
  let saving = $state(false);
  let email = $state('');
  let role = $state<UserRole>('member');
  let editing = $state<Invite | null>(null);

  const people = $derived(sortPeople(invites ?? []));

  async function load() {
    loadError = '';
    try {
      const [list, settings] = await Promise.all([api.listInvites(), api.getAdminSettings()]);
      invites = list;
      defaultUsd = settings.defaultUserLimitUsd;
    } catch (err) {
      loadError = err instanceof Error ? err.message : 'Não foi possível carregar.';
    }
  }

  /** Runs one change at a time and shows the list it returns. */
  async function change(task: () => Promise<Invite[]>, success: string): Promise<boolean> {
    if (saving) return false;
    saving = true;
    try {
      invites = await task();
      toast.success(success);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível salvar.');
      return false;
    } finally {
      saving = false;
    }
  }

  async function invite(event: SubmitEvent) {
    event.preventDefault();
    const address = email.trim();
    if (!address) return;
    const invited = await change(
      () => api.createInvite({ email: address, role }),
      'Acesso liberado. Avise a pessoa: o app não envia o convite por e-mail.'
    );
    if (!invited) return;
    email = '';
    role = 'member';
  }

  async function setRole(person: Invite, next: UserRole) {
    if (next === 'admin') {
      const confirmed = await confirmDialog.ask({
        title: 'Tornar admin?',
        message: `${person.email} poderá convidar e remover pessoas e mudar chaves, limites e orçamento.`,
        confirmLabel: 'Tornar admin',
        variant: 'warning'
      });
      if (!confirmed) return;
    }
    await change(() => api.updateInvite(person.id, { role: next }), 'Papel atualizado.');
  }

  async function setLimit(person: Invite, limit: UserLimit) {
    if (!(await change(() => api.updateInvite(person.id, { limit }), 'Limite atualizado.'))) return;
    editing = null;
    if (person.email !== session.user?.email) return;
    void api
      .getSettings()
      .then((own) => appState.setSettings(own))
      .catch(() => {});
  }

  async function remove(person: Invite) {
    const confirmed = await confirmDialog.ask({
      title: 'Remover acesso?',
      message: `${person.email} sai do app agora, em todos os dispositivos. Os dados ficam guardados e voltam com um novo convite.`,
      confirmLabel: 'Remover acesso'
    });
    if (confirmed) await change(() => api.removeInvite(person.id), 'Acesso removido.');
  }

  onMount(() => void load());
</script>

<div class="space-y-6">
  <form onsubmit={invite} class="space-y-3">
    <div>
      <h3 class="text-foreground text-sm font-medium">Convidar pessoa</h3>
      <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
        Só e-mails desta lista entram no app, com o Google ou com um código por e-mail.
      </p>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <Label for="invite-email" class="sr-only">E-mail da pessoa</Label>
      <Input
        id="invite-email"
        type="email"
        required
        maxlength={254}
        autocomplete="off"
        placeholder="pessoa@exemplo.com"
        class="h-9 min-w-52 flex-1 rounded-lg"
        bind:value={email}
        disabled={saving}
      />
      <Select.Root type="single" bind:value={role} disabled={saving}>
        <Select.Trigger aria-label="Papel" class="h-9! w-28 rounded-lg">
          {ROLE_LABELS[role]}
        </Select.Trigger>
        <Select.Content>
          <Select.Item value="member" label={ROLE_LABELS.member} />
          <Select.Item value="admin" label={ROLE_LABELS.admin} />
        </Select.Content>
      </Select.Root>
      <Button type="submit" class="h-9 rounded-lg" disabled={saving || !email.trim()}>
        <UserPlus class="size-4" aria-hidden="true" />
        Convidar
      </Button>
    </div>
  </form>

  {#if loadError}
    <ErrorAlert title="Não foi possível carregar" message={loadError} onRetry={() => void load()} />
  {:else if !invites}
    <div class="space-y-2">
      <Skeleton class="h-10 rounded-lg" />
      <Skeleton class="h-10 rounded-lg" />
    </div>
  {:else}
    <Table.Root>
      <Table.Header>
        <Table.Row>
          <Table.Head>Pessoa</Table.Head>
          <Table.Head>Limite mensal</Table.Head>
          <Table.Head class="text-right">Gasto do mês</Table.Head>
          <Table.Head class="w-10"><span class="sr-only">Ações</span></Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {#each people as person (person.id)}
          {@const removed = person.status === 'removed'}
          {@const spent = budgetProgress(
            person.monthSpentUsd * MICROS_PER_USD,
            limitUsd(person.limit, defaultUsd)
          )}
          <Table.Row class={removed ? 'opacity-60' : ''}>
            <Table.Cell class="max-w-64">
              <p class="text-foreground truncate font-medium" title={person.email}>
                {person.email}
              </p>
              <div class="mt-1 flex flex-wrap gap-1.5">
                {#if person.role === 'admin' && !removed}
                  <Badge variant="secondary">{ROLE_LABELS.admin}</Badge>
                {/if}
                <Badge variant="outline">{STATUS_LABELS[person.status]}</Badge>
              </div>
            </Table.Cell>
            <Table.Cell class="text-muted-foreground tabular-nums">
              {removed ? '—' : limitLabel(person.limit, defaultUsd)}
            </Table.Cell>
            <Table.Cell
              class={[
                'text-right tabular-nums',
                spent.level === 'exceeded' && 'text-danger font-medium',
                spent.level === 'warning' && 'text-warning font-medium'
              ]}
            >
              {formatMicrosUsd(person.monthSpentUsd * MICROS_PER_USD)}
            </Table.Cell>
            <Table.Cell class="text-right">
              {#if removed}
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onclick={() =>
                    void change(
                      () => api.createInvite({ email: person.email, role: 'member' }),
                      'Acesso liberado de novo.'
                    )}
                >
                  Convidar de novo
                </Button>
              {:else}
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger
                    aria-label={`Ações para ${person.email}`}
                    disabled={saving}
                    class="hover:bg-muted text-muted-foreground inline-flex size-8 items-center justify-center rounded-lg"
                  >
                    <Ellipsis class="size-4" aria-hidden="true" />
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end" class="min-w-48">
                    <DropdownMenu.Item onSelect={() => (editing = person)}>
                      Mudar limite
                    </DropdownMenu.Item>
                    {#if !person.protected}
                      <DropdownMenu.Item
                        onSelect={() =>
                          void setRole(person, person.role === 'admin' ? 'member' : 'admin')}
                      >
                        {person.role === 'admin' ? 'Tornar membro' : 'Tornar admin'}
                      </DropdownMenu.Item>
                      <DropdownMenu.Separator />
                      <DropdownMenu.Item variant="destructive" onSelect={() => void remove(person)}>
                        Remover acesso
                      </DropdownMenu.Item>
                    {/if}
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              {/if}
            </Table.Cell>
          </Table.Row>
        {/each}
      </Table.Body>
    </Table.Root>
  {/if}
</div>

{#if editing}
  {@const person = editing}
  <LimitDialog
    {person}
    {defaultUsd}
    {saving}
    onSave={(limit) => void setLimit(person, limit)}
    onClose={() => (editing = null)}
  />
{/if}
