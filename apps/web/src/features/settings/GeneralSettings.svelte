<script lang="ts">
  import { onMount } from 'svelte';
  import { Cpu, FileText, Save } from '@lucide/svelte';
  import {
    AI_PROVIDERS,
    DEFAULT_MODEL_CHOICE,
    DEFAULT_TARGET_PAGES,
    type AiProvider,
    type ModelChoice,
    type SettingsResponse,
    type TargetPages
  } from '@contrate-me/shared';
  import ModelSelector from '$lib/components/composed/ModelSelector.svelte';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import * as RadioGroup from '$lib/components/ui/radio-group/index.js';
  import { Separator } from '$lib/components/ui/separator/index.js';
  import { api } from '../../lib/api/index.js';
  import { appState } from '../../lib/app-state.svelte.js';
  import { confirmDialog } from '../../lib/confirm.svelte.js';
  import { toast } from '../../lib/toast.svelte.js';
  import { registerUnsavedGuard } from '../../lib/unsaved-guard.svelte.js';
  import ApiKeyField from './general/ApiKeyField.svelte';
  import { API_KEY_ENV } from './general/api-keys.js';
  import AppearanceCard from './general/AppearanceCard.svelte';
  import HealthCard from './general/HealthCard.svelte';
  import UsageCard from './general/UsageCard.svelte';

  const TARGET_PAGE_OPTIONS: readonly { value: string; label: string; description: string }[] = [
    {
      value: '1',
      label: '1 página',
      description: 'Mais enxuto: a IA oculta o que for menos relevante.'
    },
    { value: '2', label: '2 páginas', description: 'Equilíbrio entre detalhe e objetividade.' },
    { value: 'none', label: 'Sem meta', description: 'A IA decide só pela relevância para a vaga.' }
  ];

  const targetPagesValue = (pages: TargetPages) => (pages === null ? 'none' : String(pages));
  const parseTargetPages = (value: string): TargetPages =>
    value === '1' ? 1 : value === '2' ? 2 : null;

  let settings = $derived(appState.settings);
  const settingsChoice = (s: SettingsResponse): ModelChoice => ({
    model: s.defaultModel,
    reasoning: s.defaultReasoning
  });
  const sameChoice = (a: ModelChoice, b: ModelChoice) =>
    a.model === b.model && a.reasoning === b.reasoning;

  let defaultModel = $state<ModelChoice>(
    appState.settings ? settingsChoice(appState.settings) : DEFAULT_MODEL_CHOICE
  );
  let targetPages = $state<TargetPages>(appState.settings?.targetPages ?? DEFAULT_TARGET_PAGES);
  let apiKeyInputs = $state<Record<AiProvider, string>>({ deepseek: '', openai: '' });
  let shownKeys = $state<Record<AiProvider, boolean>>({ deepseek: false, openai: false });
  let saving = $state(false);

  const hasUnsavedChanges = $derived.by(() => {
    if (!settings) return false;
    return (
      !sameChoice(defaultModel, settingsChoice(settings)) ||
      targetPages !== settings.targetPages ||
      AI_PROVIDERS.some((provider) => apiKeyInputs[provider].trim())
    );
  });

  async function loadAll() {
    const initialModel = defaultModel;
    const initialTargetPages = targetPages;
    try {
      const [s] = await Promise.all([appState.loadSettings(), appState.loadHealth()]);
      if (defaultModel === initialModel) defaultModel = settingsChoice(s);
      if (targetPages === initialTargetPages) targetPages = s.targetPages;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao carregar configurações');
    }
  }

  async function saveSettings(event?: SubmitEvent) {
    event?.preventDefault();
    if (saving) return;
    saving = true;
    const deepseekApiKey = apiKeyInputs.deepseek.trim();
    const openaiApiKey = apiKeyInputs.openai.trim();
    try {
      const updated = await api.updateSettings({
        defaultModel: defaultModel.model,
        defaultReasoning: defaultModel.reasoning,
        targetPages,
        ...(deepseekApiKey ? { deepseekApiKey } : {}),
        ...(openaiApiKey ? { openaiApiKey } : {})
      });
      apiKeyInputs = { deepseek: '', openai: '' };
      shownKeys = { deepseek: false, openai: false };
      appState.setSettings(updated);
      toast.success('Configurações salvas!');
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
    void loadAll();
    return registerUnsavedGuard({
      isDirty: () => hasUnsavedChanges,
      confirm: () => ({
        title: 'Alterações não salvas nas configurações',
        message: 'Existem alterações não salvas nas configurações. Deseja sair e descartá-las?',
        confirmLabel: 'Sair sem salvar',
        cancelLabel: 'Continuar editando',
        variant: 'warning'
      })
    });
  });
</script>

<div class="space-y-6">
  <AppearanceCard />

  <HealthCard />

  <UsageCard />

  <!-- AI Settings -->
  <Card.Root class="rounded-2xl py-6">
    <Card.Content class="px-6">
      <form onsubmit={saveSettings}>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Cpu class="text-primary h-5 w-5" aria-hidden="true" />
            <h3 class="text-card-foreground text-base font-semibold">
              Modelo de IA & Chaves de API
            </h3>
          </div>
          {#if hasUnsavedChanges}
            <Badge
              variant="outline"
              class="border-warning/25 bg-warning/10 text-warning text-[11px] font-medium"
            >
              <span class="bg-warning h-1.5 w-1.5 rounded-full"></span>
              Alterações não salvas
            </Badge>
          {/if}
        </div>

        <ModelSelector
          variant="cards"
          value={defaultModel}
          onchange={(model) => (defaultModel = model)}
          class="mt-4"
        />

        <Separator class="my-6" />

        <fieldset>
          <legend class="flex items-center gap-2 text-sm font-medium">
            <FileText class="text-muted-foreground h-4 w-4" aria-hidden="true" />
            Tamanho-alvo do currículo
          </legend>
          <p class="text-muted-foreground mt-1 text-xs">
            A proposta da IA usa uma estimativa de palavras por página para decidir o que ocultar. O
            número real de páginas aparece no PDF gerado.
          </p>
          <RadioGroup.Root
            value={targetPagesValue(targetPages)}
            onValueChange={(value) => (targetPages = parseTargetPages(value))}
            class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            {#each TARGET_PAGE_OPTIONS as option (option.value)}
              {@const selected = targetPagesValue(targetPages) === option.value}
              <label
                for={`target-pages-${option.value}`}
                class={`cursor-pointer rounded-xl border p-4 text-left transition ${
                  selected
                    ? 'border-primary bg-primary/5 ring-primary/20 dark:bg-primary/15 ring-1'
                    : 'border-border bg-card hover:bg-accent/60'
                }`}
              >
                <div class="flex items-center justify-between gap-2">
                  <span
                    class={`text-sm font-semibold ${selected ? 'text-primary' : 'text-foreground'}`}
                  >
                    {option.label}
                  </span>
                  <RadioGroup.Item id={`target-pages-${option.value}`} value={option.value} />
                </div>
                <p class="text-muted-foreground mt-1.5 text-xs">{option.description}</p>
              </label>
            {/each}
          </RadioGroup.Root>
        </fieldset>

        <Separator class="my-6" />

        <div class="space-y-5">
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

        <div class="mt-6 flex justify-end">
          <Button type="submit" disabled={saving || !hasUnsavedChanges} class="rounded-xl px-5">
            <Save class="size-4" aria-hidden="true" />
            {saving ? 'Salvando...' : 'Salvar Configurações'}
          </Button>
        </div>
      </form>
    </Card.Content>
  </Card.Root>
</div>
