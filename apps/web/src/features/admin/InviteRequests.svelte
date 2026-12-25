<script lang="ts">
  import { UserPlus } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { formatShortDate } from '$lib/format.js';
  import type { AdminPanel } from './state/admin-panel.svelte.js';

  let { panel }: { panel: AdminPanel } = $props();
</script>

<ul class="divide-border divide-y">
  {#each panel.requests as request (request.id)}
    <li
      class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
    >
      <div class="min-w-0 flex-1 basis-56">
        <p class="text-foreground truncate text-sm font-medium" title={request.email}>
          {request.email}
        </p>
        <p class="text-muted-foreground text-xs">
          Pedido de {formatShortDate(request.requestedAt)}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          disabled={panel.saving}
          aria-label={`Convidar ${request.email}`}
          onclick={() => void panel.acceptRequest(request)}
        >
          <UserPlus class="size-3.5" aria-hidden="true" />
          Convidar
        </Button>
        <Button
          variant="ghost"
          size="sm"
          class="text-danger hover:text-danger"
          disabled={panel.saving}
          aria-label={`Descartar pedido de ${request.email}`}
          onclick={() => void panel.discardRequest(request)}
        >
          Descartar
        </Button>
      </div>
    </li>
  {/each}
</ul>
