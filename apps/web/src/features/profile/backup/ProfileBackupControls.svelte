<!--
  TEMPORARY scaffolding for the SQLite -> Postgres migration: export and restore the
  Master Profile as a JSON file. Delete this component (and its use in ProfilePage)
  once the migration is done.
-->
<script lang="ts">
  import { Download, Upload } from '@lucide/svelte';
  import { ProfileBackupSchema } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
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
      toast.error('Arquivo de backup do perfil inválido.');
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
      toast.success('Perfil importado!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao importar perfil');
    } finally {
      appState.profileMutating = false;
    }
  }
</script>

<div class="flex flex-wrap items-center justify-end gap-1">
  <Button
    variant="ghost"
    size="sm"
    href={api.profileBackupUrl}
    download
    class="text-muted-foreground"
  >
    <Download />
    Exportar perfil
  </Button>
  <Button
    variant="ghost"
    size="sm"
    class="text-muted-foreground"
    disabled={busy}
    onclick={() => fileInput?.click()}
  >
    <Upload />
    Importar perfil
  </Button>
  <input
    bind:this={fileInput}
    type="file"
    accept="application/json,.json"
    class="hidden"
    onchange={handleFile}
  />
</div>
