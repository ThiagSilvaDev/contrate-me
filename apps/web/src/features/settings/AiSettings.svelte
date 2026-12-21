<script lang="ts">
  import { onMount } from 'svelte';
  import { Save } from '@lucide/svelte';
  import {
    AI_PROVIDERS,
    DEFAULT_MODEL_CHOICE,
    type AiProvider,
    type ModelChoice,
    type SettingsResponse
  } from '@contrate-me/shared';
  import ModelSelector from '$lib/components/composed/ModelSelector.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { toast } from '$lib/toast.svelte.js';
  import { registerUnsavedGuard } from '$lib/unsaved-guard.svelte.js';
  import ApiKeyField from './general/ApiKeyField.svelte';
  import { API_KEY_ENV } from './general/api-keys.js';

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
  let apiKeyInputs = $state<Record<AiProvider, string>>({ deepseek: '', openai: '' });
  let shownKeys = $state<Record<AiProvider, boolean>>({ deepseek: false, openai: false });
  let saving = $state(false);

  const hasUnsavedChanges = $derived.by(() => {
    if (!settings) return false;
    return (
      !sameChoice(defaultModel, settingsChoice(settings)) ||
      AI_PROVIDERS.some((provider) => apiKeyInputs[provider].trim())
    );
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
    apiKeyInputs = { deepseek: '', openai: '' };
    shownKeys = { deepseek: false, openai: false };
  }

  async function saveSettings(event?: SubmitEvent) {
    event?.preventDefault();
    if (saving || !hasUnsavedChanges) return;
    saving = true;
    const deepseekApiKey = apiKeyInputs.deepseek.trim();
    const openaiApiKey = apiKeyInputs.openai.trim();
    try {
      const updated = await api.updateSettings({
        defaultModel: defaultModel.model,
        defaultReasoning: defaultModel.reasoning,
        ...(deepseekApiKey ? { deepseekApiKey } : {}),
        ...(openaiApiKey ? { openaiApiKey } : {})
      });
      apiKeyInputs = { deepseek: '', openai: '' };
      shownKeys = { deepseek: false, openai: false };
      appState.setSettings(updated);
      toast.success('Configurações de IA salvas!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao salvar configurações');
    } finally {
      saving = false;
    }
  }

  async function clearSavedKey(provider: AiProvider) {
    if (saving) return;
    const confirmed = await confirmDialog.ask({
      title: 'Limpar chave da API',
      message: `Tem certeza que deseja remover a chave ${API_KEY_ENV[provider]} salva localmente no banco de dados?`,
      confirmLabel: 'Limpar chave'
    });
    if (!confirmed || saving) return;

    saving = true;
    try {
      const updated = await api.updateSettings({ clearStoredApiKey: provider });
      appState.setSettings(updated);
      toast.success('Chave salva localmente removida.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao remover chave');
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

  <!-- API keys section -->
  <div class="space-y-5 py-5">
    <div>
      <h3 class="text-foreground text-sm font-medium">Chaves de API</h3>
      <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
        Armazenadas apenas localmente neste computador. Deixe vazio para manter a chave atual ou
        usar o arquivo <code class="text-foreground font-mono text-xs">.env</code>.
      </p>
    </div>

    <div class="space-y-4">
      {#each AI_PROVIDERS as provider (provider)}
        <ApiKeyField
          {provider}
          status={settings?.apiKeys[provider]}
          bind:value={apiKeyInputs[provider]}
          bind:shown={shownKeys[provider]}
          disabled={saving}
          onClear={() => clearSavedKey(provider)}
        />
      {/each}
    </div>
  </div>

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
