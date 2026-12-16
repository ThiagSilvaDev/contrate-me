<script lang="ts">
  import { onMount } from 'svelte';
  import {
    TriangleExclamationPoint,
    CircleCheck,
    Cpu,
    Eye,
    FileText,
    EyeOff,
    KeyRound,
    Monitor,
    Moon,
    Palette,
    RefreshCw,
    Save,
    Sun,
    Trash
  } from '@lucide/svelte';
  import {
    AI_PROVIDERS,
    DEFAULT_MODEL_CHOICE,
    DEFAULT_TARGET_PAGES,
    PROVIDER_LABELS,
    type AiProvider,
    type ModelChoice,
    type SettingsResponse,
    type TargetPages
  } from '@contrate-me/shared';
  import ModelSelector from '../../components/ui/ModelSelector.svelte';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import * as RadioGroup from '$lib/components/ui/radio-group/index.js';
  import { Separator } from '$lib/components/ui/separator/index.js';
  import { api } from '../../lib/api/index.js';
  import { appState } from '../../lib/app-state.svelte.js';
  import { confirmDialog } from '../../lib/confirm.svelte.js';
  import { themeStore, type ThemePreference } from '../../lib/theme.svelte.js';
  import { toast } from '../../lib/toast.svelte.js';
  import { registerUnsavedGuard } from '../../lib/unsaved-guard.svelte.js';

  const THEME_OPTIONS: readonly {
    value: ThemePreference;
    label: string;
    description: string;
    icon: typeof Sun;
  }[] = [
    {
      value: 'light',
      label: 'Claro',
      description: 'Interface clara tradicional com alto contraste.',
      icon: Sun
    },
    {
      value: 'dark',
      label: 'Escuro',
      description: 'Fundo escuro para conforto visual em ambientes com pouca luz.',
      icon: Moon
    },
    {
      value: 'system',
      label: 'Sistema',
      description: 'Acompanha automaticamente a preferência de tema do seu sistema.',
      icon: Monitor
    }
  ];

  const TARGET_PAGE_OPTIONS: readonly { value: string; label: string; description: string }[] = [
    {
      value: '1',
      label: '1 página',
      description: 'Mais enxuto: a IA oculta o que for menos relevante.'
    },
    { value: '2', label: '2 páginas', description: 'Equilíbrio entre detalhe e objetividade.' },
    { value: 'none', label: 'Sem meta', description: 'A IA decide só pela relevância para a vaga.' }
  ];

  const API_KEY_ENV: Readonly<Record<AiProvider, string>> = {
    deepseek: 'DEEPSEEK_API_KEY',
    openai: 'OPENAI_API_KEY'
  };

  const targetPagesValue = (pages: TargetPages) => (pages === null ? 'none' : String(pages));
  const parseTargetPages = (value: string): TargetPages =>
    value === '1' ? 1 : value === '2' ? 2 : null;

  let settings = $derived(appState.settings);
  let health = $derived(appState.health);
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
  let checkingHealth = $state(false);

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

  async function refreshHealth() {
    checkingHealth = true;
    try {
      const h = await appState.loadHealth();
      toast.success(
        h.pdfExport.ok
          ? 'LibreOffice Writer detectado.'
          : 'Word disponível. O PDF precisa do LibreOffice Writer.'
      );
    } catch {
      toast.error('Não foi possível verificar o ambiente.');
    } finally {
      checkingHealth = false;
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
  <!-- Appearance / Theme Card -->
  <Card.Root class="rounded-2xl py-6">
    <Card.Content class="px-6">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Palette class="text-primary h-5 w-5" aria-hidden="true" />
          <div>
            <h3 class="text-card-foreground text-base font-semibold">Aparência</h3>
            <p class="text-muted-foreground text-xs">
              Alteração aplicada imediatamente e salva neste navegador.
            </p>
          </div>
        </div>
        <Badge variant="secondary" class="text-[11px] font-medium">
          Ativo: {themeStore.isDark ? 'Modo escuro' : 'Modo claro'}
        </Badge>
      </div>

      <RadioGroup.Root
        value={themeStore.preference}
        onValueChange={(value) => themeStore.setPreference(value as ThemePreference)}
        aria-label="Tema da interface"
        class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        {#each THEME_OPTIONS as option (option.value)}
          {@const Icon = option.icon}
          {@const selected = themeStore.preference === option.value}
          <label
            for={`theme-${option.value}`}
            class={`cursor-pointer rounded-xl border p-4 text-left transition ${
              selected
                ? 'border-primary bg-primary/5 ring-primary/20 dark:bg-primary/15 ring-1'
                : 'border-border bg-card hover:bg-accent/60'
            }`}
          >
            <div class="flex items-center justify-between gap-2">
              <span
                class={`inline-flex items-center gap-2 text-sm font-semibold ${
                  selected ? 'text-primary' : 'text-foreground'
                }`}
              >
                <Icon
                  class={`h-4 w-4 ${selected ? 'text-primary' : 'text-muted-foreground'}`}
                  aria-hidden="true"
                />
                {option.label}
              </span>
              <RadioGroup.Item id={`theme-${option.value}`} value={option.value} />
            </div>
            <p class="text-muted-foreground mt-1.5 text-xs">{option.description}</p>
          </label>
        {/each}
      </RadioGroup.Root>
    </Card.Content>
  </Card.Root>

  <!-- Infra Health Card -->
  <Card.Root class="rounded-2xl py-6">
    <Card.Content class="px-6">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-card-foreground text-base font-semibold">
            Status da Infraestrutura Local
          </h3>
          <p class="text-muted-foreground text-xs">Armazenamento local e exportação de arquivos</p>
        </div>
        <Button variant="outline" size="sm" onclick={refreshHealth} disabled={checkingHealth}>
          <RefreshCw
            class={`size-3.5 ${checkingHealth ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Verificar agora
        </Button>
      </div>

      <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="border-border bg-muted/50 rounded-xl border p-4">
          <div class="flex items-center justify-between">
            <span class="text-muted-foreground text-xs font-medium">Banco SQLite</span>
            <span class="text-success inline-flex items-center gap-1 text-xs font-semibold">
              <CircleCheck class="h-4 w-4" aria-hidden="true" />
              Conectado
            </span>
          </div>
          <p class="text-muted-foreground mt-2 font-mono text-xs">WAL Mode + Foreign Keys</p>
        </div>

        <div class="border-border bg-muted/50 rounded-xl border p-4">
          <div class="flex items-center justify-between">
            <span class="text-muted-foreground text-xs font-medium">LibreOffice Writer</span>
            {#if health?.pdfExport.ok}
              <span class="text-success inline-flex items-center gap-1 text-xs font-semibold">
                <CircleCheck class="h-4 w-4" aria-hidden="true" />
                Detectado
              </span>
            {:else}
              <span class="text-warning inline-flex items-center gap-1 text-xs font-semibold">
                <TriangleExclamationPoint class="h-4 w-4" aria-hidden="true" />
                Indisponível
              </span>
            {/if}
          </div>
          {#if health?.pdfExport.ok}
            <p class="text-muted-foreground mt-2 truncate font-mono text-xs">
              {health.pdfExport.version}
            </p>
          {:else}
            <p class="text-warning mt-2 text-xs">
              Instale o LibreOffice Writer para gerar a prévia e baixar em PDF.
            </p>
          {/if}
        </div>
      </div>
    </Card.Content>
  </Card.Root>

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
            {@const status = settings?.apiKeys[provider]}
            <div>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <Label
                  for={`apiKey-${provider}`}
                  class="flex items-center gap-2 text-sm font-medium"
                >
                  <KeyRound class="text-muted-foreground h-4 w-4" aria-hidden="true" />
                  {API_KEY_ENV[provider]}
                </Label>
                {#if status}
                  <span class="text-muted-foreground text-xs">
                    {#if status.source === 'database'}
                      Salva localmente: <code class="text-foreground font-mono"
                        >{status.masked}</code
                      >
                    {:else if status.source === 'env'}
                      Via <code>.env</code>:
                      <code class="text-foreground font-mono">{status.masked}</code>
                    {:else}
                      <span class="text-warning font-medium">Nenhuma chave configurada</span>
                    {/if}
                  </span>
                {/if}
              </div>
              <div class="mt-2 flex gap-2">
                <div class="relative flex-1">
                  <Input
                    id={`apiKey-${provider}`}
                    type={shownKeys[provider] ? 'text' : 'password'}
                    bind:value={apiKeyInputs[provider]}
                    autocomplete="off"
                    placeholder="sk-... (opcional se já definida no .env)"
                    class="h-10 rounded-xl pr-10"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onclick={() => (shownKeys[provider] = !shownKeys[provider])}
                    aria-label={shownKeys[provider]
                      ? `Ocultar chave da ${PROVIDER_LABELS[provider]}`
                      : `Mostrar chave da ${PROVIDER_LABELS[provider]}`}
                    class="text-muted-foreground absolute top-1/2 right-2 -translate-y-1/2"
                  >
                    {#if shownKeys[provider]}
                      <EyeOff class="size-4" aria-hidden="true" />
                    {:else}
                      <Eye class="size-4" aria-hidden="true" />
                    {/if}
                  </Button>
                </div>
                {#if status?.source === 'database'}
                  <Button
                    type="button"
                    variant="outline"
                    onclick={() => clearSavedKey(provider)}
                    disabled={saving}
                    class="border-danger/25 text-danger hover:bg-danger/15 text-xs"
                  >
                    <Trash class="size-3.5" aria-hidden="true" />
                    Limpar chave local
                  </Button>
                {/if}
              </div>
            </div>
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
