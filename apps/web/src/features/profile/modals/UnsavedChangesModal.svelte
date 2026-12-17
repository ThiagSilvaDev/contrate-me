<script lang="ts">
  import { Save } from '@lucide/svelte';
  import Modal from '$lib/components/composed/Modal.svelte';
  import { Button } from '$lib/components/ui/button/index.js';

  interface Props {
    open: boolean;
    saving: boolean;
    canSaveAndLeave: boolean;
    unsavedItems: string[];
    onStay: () => void;
    onDiscard: () => void;
    onSaveAndLeave: () => void;
  }

  let { open, saving, canSaveAndLeave, unsavedItems, onStay, onDiscard, onSaveAndLeave }: Props =
    $props();
</script>

<Modal
  {open}
  onClose={onStay}
  disabled={saving}
  titleId="unsaved-changes-title"
  maxWidthClass="max-w-md"
>
  <div class="bg-warning text-warning-foreground rounded-t-2xl px-6 py-4">
    <h3 id="unsaved-changes-title" class="text-base font-semibold">Alterações não salvas</h3>
  </div>

  <div class="p-6">
    <p class="text-muted-foreground text-sm">
      Você possui alterações pendentes no currículo base. Se sair agora sem salvar, essas
      informações serão perdidas.
    </p>

    {#if unsavedItems.length > 0}
      <ul
        class="border-warning/25 bg-warning/10 text-warning mt-3 space-y-1 rounded-xl border px-3.5 py-2.5 text-xs"
      >
        {#each unsavedItems as item (item)}
          <li class="flex items-center gap-2">
            <span class="bg-warning h-1.5 w-1.5 shrink-0 rounded-full"></span>
            <span>{item}</span>
          </li>
        {/each}
      </ul>
    {/if}

    <div class="mt-6 flex flex-wrap items-center justify-end gap-2">
      <Button variant="outline" size="sm" onclick={onStay} disabled={saving}>
        Ficar na página
      </Button>
      <Button
        variant="outline"
        size="sm"
        onclick={onDiscard}
        disabled={saving}
        class="border-danger/25 bg-danger/10 text-danger hover:bg-danger/15"
      >
        Descartar e sair
      </Button>
      {#if canSaveAndLeave}
        <Button size="sm" onclick={onSaveAndLeave} disabled={saving}>
          <Save class="size-3.5" />
          {saving ? 'Salvando...' : 'Salvar e sair'}
        </Button>
      {/if}
    </div>
  </div>
</Modal>
