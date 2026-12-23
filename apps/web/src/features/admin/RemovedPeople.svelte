<script lang="ts">
  import { Trash2 } from '@lucide/svelte';
  import type { Invite } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import type { AdminPanel } from './state/admin-panel.svelte.js';

  interface Props {
    panel: AdminPanel;
    onInviteAgain: (person: Invite) => void;
  }

  let { panel, onInviteAgain }: Props = $props();
</script>

<ul class="divide-border divide-y">
  {#each panel.removed as person (person.id)}
    <li
      class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
    >
      <div class="min-w-0 flex-1 basis-56">
        <p class="text-foreground truncate text-sm font-medium" title={person.email}>
          {person.name || person.email}
        </p>
        {#if person.name}
          <p class="text-muted-foreground truncate text-xs" title={person.email}>{person.email}</p>
        {/if}
      </div>
      <div class="flex flex-wrap items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          disabled={panel.saving}
          aria-label={`Convidar ${person.email} de novo`}
          onclick={() => onInviteAgain(person)}
        >
          Convidar de novo
        </Button>
        <Button
          variant="ghost"
          size="sm"
          class="text-danger hover:text-danger"
          disabled={panel.saving}
          aria-label={`Excluir dados de ${person.email}`}
          onclick={() => void panel.deleteData(person)}
        >
          <Trash2 class="size-3.5" aria-hidden="true" />
          Excluir dados
        </Button>
      </div>
    </li>
  {/each}
</ul>
