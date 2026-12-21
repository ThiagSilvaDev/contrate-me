<script lang="ts">
  import { onMount } from 'svelte';
  import { Save } from '@lucide/svelte';
  import { DEFAULT_RESUME_SECTION_ORDER, type ResumeSectionKey } from '@contrate-me/shared';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import SectionOrderEditor from './SectionOrderEditor.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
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

  function resetOrder() {
    if (appState.settings) {
      order = [...appState.settings.defaultSectionOrder];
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

<div class="space-y-5">
  <p class="text-muted-foreground text-sm leading-relaxed">
    Defina a ordem padrão das seções para novos currículos. Você ainda pode ajustar a ordem por
    candidatura na Revisão Interativa.
  </p>

  {#if loading}
    <p role="status" class="text-muted-foreground text-sm">Carregando a ordem das seções…</p>
  {:else if error}
    <ErrorAlert title={error} onRetry={load} />
  {:else}
    <SectionOrderEditor {order} {saving} onchange={(next) => (order = next)} />

    <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
      <div class="min-h-5">
        {#if dirty}
          <span class="text-warning inline-flex items-center gap-1.5 text-[0.8125rem] font-medium">
            <span class="bg-warning size-1.5 rounded-full" aria-hidden="true"></span>
            Alterações não salvas
          </span>
        {/if}
      </div>

      <div class="flex items-center gap-2">
        {#if dirty}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="rounded-lg"
            disabled={saving}
            onclick={resetOrder}
          >
            Descartar
          </Button>
        {/if}
        <Button size="sm" class="rounded-lg px-4" onclick={save} disabled={!dirty || saving}>
          <Save class="size-3.5" aria-hidden="true" />
          {saving ? 'Salvando…' : 'Salvar ordem padrão'}
        </Button>
      </div>
    </div>
  {/if}
</div>
