<script lang="ts">
  import { onMount } from 'svelte';
  import { Save } from '@lucide/svelte';
  import { AI_PROVIDERS, type AdminSettings, type AiProvider } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { registerUnsavedGuard } from '$lib/unsaved-guard.svelte.js';
  import ApiKeyField from '../settings/general/ApiKeyField.svelte';
  import { API_KEY_ENV } from '../settings/general/api-keys.js';
  import type { AdminPanel } from './state/admin-panel.svelte.js';

  let { panel, settings }: { panel: AdminPanel; settings: AdminSettings } = $props();

  let keyInputs = $state<Record<AiProvider, string>>({ deepseek: '', openai: '' });
  let shownKeys = $state<Record<AiProvider, boolean>>({ deepseek: false, openai: false });

  const typedKeys = $derived(AI_PROVIDERS.some((provider) => keyInputs[provider].trim()));

  async function saveKeys(event: SubmitEvent) {
    event.preventDefault();
    const deepseekApiKey = keyInputs.deepseek.trim();
    const openaiApiKey = keyInputs.openai.trim();
    const saved = await panel.saveSettings(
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
    if (confirmed) await panel.saveSettings({ clearStoredApiKey: provider }, 'Chave removida.');
  }

  onMount(() =>
    registerUnsavedGuard({
      isDirty: () => typedKeys,
      confirm: () => ({
        title: 'Chave não salva',
        message: 'Você digitou uma chave de API e ainda não salvou. Deseja sair e descartá-la?',
        confirmLabel: 'Sair sem salvar',
        cancelLabel: 'Continuar editando',
        variant: 'warning'
      })
    })
  );
</script>

<Card.Root>
  <Card.Header>
    <Card.Title><h2>Chaves de API</h2></Card.Title>
    <Card.Description>
      Usadas nas chamadas de todas as pessoas e guardadas no banco do app. Deixe vazio para manter a
      chave atual ou usar o arquivo
      <code class="text-foreground font-mono text-xs">.env</code>.
    </Card.Description>
  </Card.Header>
  <Card.Content>
    <form onsubmit={saveKeys} class="space-y-5">
      <div class="grid gap-5 lg:grid-cols-2">
        {#each AI_PROVIDERS as provider (provider)}
          <ApiKeyField
            {provider}
            status={settings.apiKeys[provider]}
            bind:value={keyInputs[provider]}
            bind:shown={shownKeys[provider]}
            disabled={panel.saving}
            onClear={() => void clearKey(provider)}
          />
        {/each}
      </div>
      <div class="flex justify-end">
        <Button
          type="submit"
          size="sm"
          class="rounded-lg px-4"
          disabled={panel.saving || !typedKeys}
        >
          <Save class="size-3.5" aria-hidden="true" />
          Salvar chaves
        </Button>
      </div>
    </form>
  </Card.Content>
</Card.Root>
