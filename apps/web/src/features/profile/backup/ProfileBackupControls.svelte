<!--
  TEMPORARY scaffolding for the SQLite -> Postgres migration: export and restore the
  Master Profile as a JSON file. Delete this component (and its use in ProfilePage)
  once the migration is done.
-->
<script lang="ts">
  import { Download, Ellipsis, Upload } from '@lucide/svelte';
  import { ProfileBackupSchema } from '@vitfolio/shared';
  import { buttonVariants } from '$lib/components/ui/button/index.js';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { toast } from '$lib/toast.svelte.js';

  let fileInput = $state<HTMLInputElement | null>(null);
  const busy = $derived(appState.profileMutating);

  async function handleFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busy) return;

    let parsed;
    try {
      parsed = ProfileBackupSchema.safeParse(JSON.parse(await file.text()));
    } catch {
      parsed = null;
    }
    if (!parsed?.success) {
      toast.error('Este arquivo não é um perfil exportado daqui.');
      return;
    }

    const confirmed = await confirmDialog.ask({
      title: 'Substituir o perfil atual?',
      message:
        'Todo o seu Perfil mestre será substituído pelo conteúdo do arquivo. Essa ação não pode ser desfeita.',
      confirmLabel: 'Substituir perfil',
      variant: 'warning'
    });
    if (!confirmed) return;

    appState.profileMutating = true;
    try {
      appState.setProfile(await api.restoreProfileBackup(parsed.data));
      toast.success('Perfil restaurado!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao restaurar o perfil');
    } finally {
      appState.profileMutating = false;
    }
  }
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger
    class={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
    aria-label="Mais ações do perfil"
    title="Mais ações do perfil"
  >
    <Ellipsis aria-hidden="true" />
  </DropdownMenu.Trigger>
  <DropdownMenu.Content align="end" collisionPadding={8} class="w-auto min-w-52">
    <DropdownMenu.Item>
      {#snippet child({ props })}
        <a {...props} href={api.profileBackupUrl} download>
          <Download aria-hidden="true" />
          Exportar perfil
        </a>
      {/snippet}
    </DropdownMenu.Item>
    <DropdownMenu.Item disabled={busy} onSelect={() => fileInput?.click()}>
      <Upload aria-hidden="true" />
      Restaurar perfil exportado
    </DropdownMenu.Item>
  </DropdownMenu.Content>
</DropdownMenu.Root>
<input
  bind:this={fileInput}
  type="file"
  accept="application/json,.json"
  class="hidden"
  tabindex="-1"
  aria-label="Arquivo do perfil exportado"
  onchange={handleFile}
/>
