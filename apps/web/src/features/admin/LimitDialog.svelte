<script lang="ts">
  import type { Invite, UserLimit } from '@contrate-me/shared';
  import Modal from '$lib/components/composed/Modal.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import LimitFields from './LimitFields.svelte';
  import { limitDraft, parseLimitDraft } from './people.js';

  interface Props {
    person: Invite;
    defaultUsd: number | null;
    saving: boolean;
    onSave: (limit: UserLimit) => void;
    onClose: () => void;
  }

  let { person, defaultUsd, saving, onSave, onClose }: Props = $props();

  // The dialog is mounted for one person at a time, so it starts from what they have.
  // svelte-ignore state_referenced_locally
  let draft = $state(limitDraft(person.limit));
  let error = $state('');

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const parsed = parseLimitDraft(draft);
    if (parsed.ok) onSave(parsed.limit);
    else error = parsed.error;
  }
</script>

<Modal open={true} {onClose} disabled={saving} titleId="limit-title" maxWidthClass="max-w-md">
  <form onsubmit={submit} class="space-y-5 p-6">
    <div>
      <h2 id="limit-title" class="text-base font-semibold">Limite mensal de IA</h2>
      <p class="text-muted-foreground mt-1 text-sm break-all">{person.email}</p>
    </div>
    <LimitFields bind:draft bind:error {defaultUsd} />
    <div class="flex justify-end gap-2">
      <Button type="button" variant="ghost" onclick={onClose} disabled={saving}>Cancelar</Button>
      <Button type="submit" disabled={saving}>{saving ? 'Salvando…' : 'Salvar limite'}</Button>
    </div>
  </form>
</Modal>
