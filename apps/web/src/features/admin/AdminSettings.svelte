<script lang="ts">
  import { onMount } from 'svelte';
  import { Save } from '@lucide/svelte';
  import {
    AI_PROVIDERS,
    MICROS_PER_USD,
    type AdminSettings,
    type AiProvider,
    type UpdateAdminSettingsInput
  } from '@contrate-me/shared';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { toast } from '$lib/toast.svelte.js';
  import { registerUnsavedGuard } from '$lib/unsaved-guard.svelte.js';
  import ApiKeyField from '../settings/general/ApiKeyField.svelte';
  import SpendProgress from '../settings/general/SpendProgress.svelte';
  import { API_KEY_ENV } from '../settings/general/api-keys.js';
  import AmountField from './AmountField.svelte';

  let settings = $state<AdminSettings | null>(null);
  let loadError = $state('');
  let saving = $state(false);
  let keyInputs = $state<Record<AiProvider, string>>({ deepseek: '', openai: '' });
  let shownKeys = $state<Record<AiProvider, boolean>>({ deepseek: false, openai: false });

  const typedKeys = $derived(AI_PROVIDERS.some((provider) => keyInputs[provider].trim()));

  async function load() {
    loadError = '';
    try {
      settings = await api.getAdminSettings();
    } catch (err) {
      loadError = err instanceof Error ? err.message : 'Não foi possível carregar.';
    }
  }

  async function save(input: UpdateAdminSettingsInput, success: string): Promise<boolean> {
    if (saving) return false;
    saving = true;
    try {
      settings = await api.updateAdminSettings(input);
      toast.success(success);
      // The admin's own limit and the available models may depend on what changed.
      void api
        .getSettings()
        .then((own) => appState.setSettings(own))
        .catch(() => {});
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao salvar.');
      return false;
    } finally {
      saving = false;
    }
  }

  async function saveKeys(event: SubmitEvent) {
    event.preventDefault();
    const deepseekApiKey = keyInputs.deepseek.trim();
    const openaiApiKey = keyInputs.openai.trim();
    const saved = await save(
      {
        ...(deepseekApiKey ? { deepseekApiKey } : {}),
        ...(openaiApiKey ? { openaiApiKey } : {})
      },
      'Chaves de API salvas!'
    );
    if (!saved) return;
    keyInputs = { deepseek: '', openai: '' };
    shownKeys = { deepseek: false, openai: false };
  }

  async function clearKey(provider: AiProvider) {
    const confirmed = await confirmDialog.ask({
      title: 'Limpar chave da API',
      message: `Remover a chave ${API_KEY_ENV[provider]} salva no app? Sem uma chave no arquivo .env, a IA deste provedor para para todas as pessoas.`,
      confirmLabel: 'Limpar chave'
    });
    if (confirmed) await save({ clearStoredApiKey: provider }, 'Chave removida.');
  }

  onMount(() => {
    void load();
    return registerUnsavedGuard({
      isDirty: () => typedKeys,
      confirm: () => ({
        title: 'Chave não salva',
        message: 'Você digitou uma chave de API e ainda não salvou. Deseja sair e descartá-la?',
        confirmLabel: 'Sair sem salvar',
        cancelLabel: 'Continuar editando',
        variant: 'warning'
      })
    });
  });
</script>

{#if settings}
  <div class="divide-border/75 divide-y">
    <div class="space-y-3.5 pb-6">
      <AmountField
        id="monthly-budget-usd"
        label="Orçamento mensal do app (US$)"
        description="Soma o gasto de todas as pessoas. Avisa em 80% e bloqueia a IA para todo mundo em 100%. Deixe vazio para não limitar."
        value={settings.monthlyBudgetUsd}
        onSave={(monthlyBudgetUsd) =>
          save(
            { monthlyBudgetUsd },
            monthlyBudgetUsd === null ? 'Orçamento do app removido.' : 'Orçamento do app salvo!'
          )}
      />
      {#if settings.monthlyBudgetUsd !== null}
        <SpendProgress
          spentMicros={settings.monthSpentUsd * MICROS_PER_USD}
          limitUsd={settings.monthlyBudgetUsd}
          label="Uso do orçamento mensal do app"
        />
      {/if}
    </div>

    <div class="py-6">
      <AmountField
        id="default-user-limit-usd"
        label="Limite mensal padrão por pessoa (US$)"
        description="Vale para quem não tem um limite próprio em Pessoas e limites. Deixe vazio para não limitar."
        value={settings.defaultUserLimitUsd}
        onSave={(defaultUserLimitUsd) =>
          save(
            { defaultUserLimitUsd },
            defaultUserLimitUsd === null ? 'Limite padrão removido.' : 'Limite padrão salvo!'
          )}
      />
    </div>

    <form onsubmit={saveKeys} class="space-y-5 pt-6">
      <div>
        <h3 class="text-foreground text-sm font-medium">Chaves de API</h3>
        <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
          Usadas nas chamadas de todas as pessoas e guardadas no banco do app. Deixe vazio para
          manter a chave atual ou usar o arquivo
          <code class="text-foreground font-mono text-xs">.env</code>.
        </p>
      </div>
      <div class="space-y-4">
        {#each AI_PROVIDERS as provider (provider)}
          <ApiKeyField
            {provider}
            status={settings.apiKeys[provider]}
            bind:value={keyInputs[provider]}
            bind:shown={shownKeys[provider]}
            disabled={saving}
            onClear={() => void clearKey(provider)}
          />
        {/each}
      </div>
      <div class="flex justify-end">
        <Button type="submit" size="sm" class="rounded-lg px-4" disabled={saving || !typedKeys}>
          <Save class="size-3.5" aria-hidden="true" />
          Salvar chaves
        </Button>
      </div>
    </form>
  </div>
{:else if loadError}
  <ErrorAlert title="Não foi possível carregar" message={loadError} onRetry={() => void load()} />
{:else}
  <div class="space-y-4">
    <Skeleton class="h-20 rounded-lg" />
    <Skeleton class="h-20 rounded-lg" />
    <Skeleton class="h-32 rounded-lg" />
  </div>
{/if}
