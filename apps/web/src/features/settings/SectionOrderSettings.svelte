<script lang="ts">
  import { onMount } from 'svelte';
  import { DEFAULT_RESUME_SECTION_ORDER, type ResumeSectionKey } from '@contrate-me/shared';
  import ErrorAlert from '../../components/ui/ErrorAlert.svelte';
  import SectionOrderEditor from '../applications/review/SectionOrderEditor.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { toast } from '$lib/toast.svelte.js';
  import { registerUnsavedGuard } from '$lib/unsaved-guard.svelte.js';

  let order = $state<ResumeSectionKey[]>([...DEFAULT_RESUME_SECTION_ORDER]);
  let loading = $state(true);
  let saving = $state(false);
  let error = $state('');
  const dirty = $derived(
    !loading && !error && order.join(',') !== appState.settings?.defaultSectionOrder.join(',')
  );

  async function load() {
    loading = true;
    error = '';
    try {
      order = [...(await appState.loadSettings()).defaultSectionOrder];
    } catch {
      error = 'Não foi possível carregar a ordem padrão das seções.';
    } finally {
      loading = false;
    }
  }

  async function save() {
    saving = true;
    try {
      const settings = await api.updateSettings({ defaultSectionOrder: order });
      appState.setSettings(settings);
      order = [...settings.defaultSectionOrder];
      toast.success('Ordem padrão salva.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível salvar a ordem.');
    } finally {
      saving = false;
    }
  }

  onMount(() => {
    void load();
    return registerUnsavedGuard({
      isDirty: () => dirty,
      confirm: () => ({
        title: 'Alterações não salvas',
        message: 'A ordem padrão das seções foi alterada.',
        confirmLabel: 'Sair sem salvar',
        variant: 'warning'
      })
    });
  });
</script>

<Card.Root>
  <Card.Header>
    <Card.Title>Ordem padrão das seções</Card.Title>
    <Card.Description
      >Você pode ajustar a ordem por candidatura na Revisão Interativa.</Card.Description
    >
  </Card.Header>
  <Card.Content class="space-y-4">
    {#if loading}
      <p role="status" class="text-muted-foreground text-sm">Carregando a ordem das seções…</p>
    {:else if error}
      <ErrorAlert title={error} onRetry={load} />
    {:else}
      <SectionOrderEditor {order} {saving} onchange={(next) => (order = next)} />
      <Button size="sm" onclick={save} disabled={!dirty || saving}>Salvar ordem padrão</Button>
    {/if}
  </Card.Content>
</Card.Root>
