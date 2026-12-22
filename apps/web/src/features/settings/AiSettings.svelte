<script lang="ts">
  import { onMount } from 'svelte';
  import { Save } from '@lucide/svelte';
  import {
    DEFAULT_MODEL_CHOICE,
    PROVIDER_LABELS,
    type ModelChoice,
    type SettingsResponse
  } from '@contrate-me/shared';
  import ModelSelector from '$lib/components/composed/ModelSelector.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { router } from '$lib/router.svelte.js';
  import { session } from '$lib/session.svelte.js';
  import { toast } from '$lib/toast.svelte.js';
  import { registerUnsavedGuard } from '$lib/unsaved-guard.svelte.js';

  const settings = $derived(appState.settings);
  const settingsChoice = (s: SettingsResponse): ModelChoice => ({
    model: s.defaultModel,
    reasoning: s.defaultReasoning
  });
  const sameChoice = (a: ModelChoice, b: ModelChoice) =>
    a.model === b.model && a.reasoning === b.reasoning;

  let defaultModel = $state<ModelChoice>(
    appState.settings ? settingsChoice(appState.settings) : DEFAULT_MODEL_CHOICE
  );
  let saving = $state(false);

  const missingKeys = $derived(
    appState.missingKeys(defaultModel.model).map((provider) => PROVIDER_LABELS[provider])
  );

  const hasUnsavedChanges = $derived.by(() => {
    if (!settings) return false;
    return !sameChoice(defaultModel, settingsChoice(settings));
  });

  async function load() {
    const initialModel = defaultModel;
    try {
      const s = await appState.loadSettings();
      if (defaultModel === initialModel) defaultModel = settingsChoice(s);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao carregar configurações de IA');
    }
  }

  function discardChanges() {
    if (settings) {
      defaultModel = settingsChoice(settings);
    }
  }

  async function saveSettings(event?: SubmitEvent) {
    event?.preventDefault();
    if (saving || !hasUnsavedChanges) return;
    saving = true;
    try {
      const updated = await api.updateSettings({
        defaultModel: defaultModel.model,
        defaultReasoning: defaultModel.reasoning
      });
      appState.setSettings(updated);
      toast.success('Configurações de IA salvas!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao salvar configurações');
    } finally {
      saving = false;
    }
  }

  onMount(() => {
    void load();
    return registerUnsavedGuard({
      isDirty: () => hasUnsavedChanges,
      confirm: () => ({
        title: 'Alterações não salvas nas configurações',
        message:
          'Existem alterações não salvas nas configurações de IA. Deseja sair e descartá-las?',
        confirmLabel: 'Sair sem salvar',
        cancelLabel: 'Continuar editando',
        variant: 'warning'
      })
    });
  });
</script>

<form onsubmit={saveSettings} class="divide-border/75 divide-y">
  <!-- Default model row -->
  <div class="space-y-3 pb-5">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div class="min-w-0">
        <Label for="default-ai-model" class="text-foreground text-sm font-medium">
          Modelo padrão
        </Label>
        <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
          Usado por padrão ao analisar vagas e adaptar novos currículos.
        </p>
      </div>
      <ModelSelector
        id="default-ai-model"
        variant="select"
        value={defaultModel}
        onchange={(model) => (defaultModel = model)}
        disabled={saving}
        class="h-9 w-full shrink-0 rounded-lg sm:w-64"
      />
    </div>
    <p class="text-muted-foreground text-[0.8125rem] leading-relaxed">
      Automático usa o GPT-6.2 Sol no diagnóstico e na proposta do currículo e o DeepSeek Flash no
      resto, por isso precisa das duas chaves. Com mais raciocínio, o modelo pensa antes de
      responder: respostas mais cuidadosas, porém mais lentas e caras.
    </p>
  </div>

  {#if missingKeys.length > 0}
    <p class="text-warning py-4 text-[0.8125rem]" role="status">
      Este modelo está sem chave da API ({missingKeys.join(' e ')}).
      {#if session.isAdmin}
        <a
          href="/settings/admin"
          class="font-medium underline underline-offset-2"
          onclick={(event) => {
            event.preventDefault();
            void router.navigate('/settings/admin');
          }}>Adicionar chave</a
        >
      {:else}
        Escolha outro ou fale com quem administra o app.
      {/if}
    </p>
  {/if}

  <!-- Footer action row -->
  <div class="flex flex-wrap items-center justify-between gap-3 pt-5">
    <div class="min-h-5">
      {#if hasUnsavedChanges}
        <span class="text-warning inline-flex items-center gap-1.5 text-[0.8125rem] font-medium">
          <span class="bg-warning size-1.5 rounded-full" aria-hidden="true"></span>
          Alterações não salvas
        </span>
      {/if}
    </div>

    <div class="flex items-center gap-2">
      {#if hasUnsavedChanges}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          class="rounded-lg"
          disabled={saving}
          onclick={discardChanges}
        >
          Descartar
        </Button>
      {/if}
      <Button
        type="submit"
        size="sm"
        disabled={saving || !hasUnsavedChanges}
        class="rounded-lg px-4"
      >
        <Save class="size-3.5" aria-hidden="true" />
        {saving ? 'Salvando…' : 'Salvar alterações'}
      </Button>
    </div>
  </div>
</form>
