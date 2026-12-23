<script lang="ts">
  import { Copy, Send } from '@lucide/svelte';
  import type { Invite } from '@contrate-me/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import { formatShortDate } from '$lib/format.js';
  import { copyInvite } from './copy-invite.js';
  import { limitLabel, ROLE_LABELS } from './people.js';
  import type { AdminPanel } from './state/admin-panel.svelte.js';

  interface Props {
    panel: AdminPanel;
    defaultUsd: number | null;
    onEditLimit: (person: Invite) => void;
  }

  let { panel, defaultUsd, onEditLimit }: Props = $props();
</script>

<ul class="divide-border divide-y">
  {#each panel.pending as person (person.id)}
    <li
      class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
    >
      <div class="min-w-0 flex-1 basis-56">
        <div class="flex items-center gap-2">
          <p class="text-foreground truncate text-sm font-medium" title={person.email}>
            {person.email}
          </p>
          {#if person.role === 'admin'}
            <Badge variant="secondary">{ROLE_LABELS.admin}</Badge>
          {/if}
        </div>
        <p class="text-muted-foreground text-xs">
          Convite de {formatShortDate(person.createdAt)} ·
          <button
            type="button"
            class="hover:text-foreground underline underline-offset-2"
            aria-label={`Mudar o limite de ${person.email}: ${limitLabel(person.limit, defaultUsd)}`}
            disabled={panel.saving}
            onclick={() => onEditLimit(person)}
          >
            Limite: {limitLabel(person.limit, defaultUsd)}
          </button>
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          disabled={panel.saving}
          aria-label={`Reenviar convite para ${person.email}`}
          onclick={() => void panel.resend(person)}
        >
          <Send class="size-3.5" aria-hidden="true" />
          Reenviar
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Copiar convite de ${person.email}`}
          onclick={() => void copyInvite(person.email)}
        >
          <Copy class="size-3.5" aria-hidden="true" />
          Copiar
        </Button>
        {#if !person.protected}
          <Button
            variant="ghost"
            size="sm"
            class="text-danger hover:text-danger"
            disabled={panel.saving}
            aria-label={`Cancelar convite de ${person.email}`}
            onclick={() => void panel.cancelInvite(person)}
          >
            Cancelar
          </Button>
        {/if}
      </div>
    </li>
  {/each}
</ul>
