<script lang="ts">
  import { CircleCheck, Copy, TriangleAlert } from '@lucide/svelte';
  import type { Invite, UserRole } from '@contrate-me/shared';
  import Modal from '$lib/components/composed/Modal.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import { copyInvite, inviteText } from './copy-invite.js';
  import LimitFields from './LimitFields.svelte';
  import { limitDraft, parseLimitDraft, ROLE_LABELS } from './people.js';
  import type { AdminPanel } from './state/admin-panel.svelte.js';

  interface Props {
    panel: AdminPanel;
    /** Someone removed, to be invited again. */
    person?: Invite;
    onClose: () => void;
  }

  let { panel, person, onClose }: Props = $props();

  // Mounted once per invite, so the form only starts from the person.
  // svelte-ignore state_referenced_locally
  let email = $state(person?.email ?? '');
  // svelte-ignore state_referenced_locally
  let draft = $state(limitDraft(person?.limit));
  let role = $state<UserRole>('member');
  let limitError = $state('');
  let done = $state<{ email: string; emailSent: boolean } | null>(null);

  /** Someone removed whose email is in the form: their data and limit come back with them. */
  const returning = $derived(
    panel.removed.find((removed) => removed.email === email.trim().toLowerCase())
  );
  // svelte-ignore state_referenced_locally
  let filledFor = person?.id;

  /** Starts from the limit a returning person had, instead of resetting it to the default. */
  function fillReturning() {
    if (returning?.id === filledFor) return;
    filledFor = returning?.id;
    draft = limitDraft(returning?.limit);
    limitError = '';
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const parsed = parseLimitDraft(draft);
    if (!parsed.ok) {
      limitError = parsed.error;
      return;
    }
    const address = email.trim().toLowerCase();
    const result = await panel.invite({ email: address, role, limit: parsed.limit });
    if (result) done = { email: address, emailSent: result.emailSent };
  }

  function another() {
    email = '';
    role = 'member';
    draft = limitDraft();
    filledFor = undefined;
    done = null;
  }
</script>

<Modal
  open={true}
  {onClose}
  disabled={panel.saving}
  titleId="invite-title"
  maxWidthClass="max-w-md"
>
  {#if done}
    <div class="space-y-5 p-6">
      <div class="flex items-start gap-3" role="status">
        {#if done.emailSent}
          <CircleCheck class="text-success mt-0.5 size-5 shrink-0" aria-hidden="true" />
        {:else}
          <TriangleAlert class="text-warning mt-0.5 size-5 shrink-0" aria-hidden="true" />
        {/if}
        <div class="min-w-0">
          <h2 id="invite-title" class="text-base font-semibold">
            {done.emailSent ? 'Convite enviado' : 'Acesso liberado, mas o e-mail não foi enviado'}
          </h2>
          <p class="text-muted-foreground mt-1 text-sm wrap-break-word">
            {done.emailSent
              ? `${done.email} já pode entrar. Se o e-mail não chegar, envie o texto abaixo.`
              : `${done.email} já pode entrar. Copie o texto abaixo e envie você mesmo.`}
          </p>
        </div>
      </div>
      <p
        class="bg-muted/50 border-border rounded-lg border p-3 text-sm wrap-break-word whitespace-pre-line"
      >
        {inviteText(done.email)}
      </p>
      <div class="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onclick={another}>Convidar outra</Button>
        <Button variant="outline" onclick={() => void copyInvite(done!.email)}>
          <Copy class="size-4" aria-hidden="true" />
          Copiar convite
        </Button>
        <Button onclick={onClose}>Concluir</Button>
      </div>
    </div>
  {:else}
    <form onsubmit={submit} class="space-y-5 p-6">
      <div>
        <h2 id="invite-title" class="text-base font-semibold">Convidar pessoa</h2>
        <p class="text-muted-foreground mt-1 text-sm">
          Ela recebe um e-mail com o endereço do app e entra com esse e-mail.
        </p>
      </div>
      <div class="space-y-2">
        <Label for="invite-email">E-mail</Label>
        <Input
          id="invite-email"
          type="email"
          required
          maxlength={254}
          autocomplete="off"
          placeholder="pessoa@exemplo.com"
          bind:value={email}
          oninput={fillReturning}
          disabled={panel.saving}
        />
        {#if returning}
          <p class="text-muted-foreground text-xs" role="status">
            Esta pessoa já usou o app: os dados e o limite que ela tinha voltam com o convite.
          </p>
        {/if}
      </div>
      <fieldset class="space-y-3">
        <legend class="text-sm font-medium">Limite mensal de IA</legend>
        <LimitFields
          bind:draft
          bind:error={limitError}
          defaultUsd={panel.settings?.defaultUserLimitUsd ?? null}
        />
      </fieldset>
      <div class="space-y-2">
        <Label for="invite-role">Papel</Label>
        <Select.Root type="single" bind:value={role} disabled={panel.saving}>
          <Select.Trigger id="invite-role" class="w-full">{ROLE_LABELS[role]}</Select.Trigger>
          <Select.Content>
            <Select.Item value="member" label={ROLE_LABELS.member} />
            <Select.Item value="admin" label={ROLE_LABELS.admin} />
          </Select.Content>
        </Select.Root>
        {#if role === 'admin'}
          <p class="text-warning text-xs" role="status">
            Admins convidam e removem pessoas, excluem dados e mudam limites e orçamento.
          </p>
        {/if}
      </div>
      <div class="flex justify-end gap-2">
        <Button type="button" variant="ghost" onclick={onClose} disabled={panel.saving}>
          Cancelar
        </Button>
        <Button type="submit" disabled={panel.saving || !email.trim()}>
          {panel.saving ? 'Enviando…' : 'Enviar convite'}
        </Button>
      </div>
    </form>
  {/if}
</Modal>
