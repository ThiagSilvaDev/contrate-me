<script lang="ts">
  import { onMount } from 'svelte';
  import {
    ChevronRight,
    CircleCheck,
    Monitor,
    Moon,
    RefreshCw,
    Sun,
    TriangleExclamationPoint
  } from '@lucide/svelte';
  import { DEFAULT_TARGET_PAGES, MODEL_INFO, type TargetPages } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as ToggleGroup from '$lib/components/ui/toggle-group/index.js';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { router } from '$lib/router.svelte.js';
  import { themeStore, type ThemePreference } from '$lib/theme.svelte.js';
  import { toast } from '$lib/toast.svelte.js';

  const THEME_OPTIONS: readonly {
    value: ThemePreference;
    label: string;
    icon: typeof Sun;
  }[] = [
    { value: 'light', label: 'Claro', icon: Sun },
    { value: 'dark', label: 'Escuro', icon: Moon },
    { value: 'system', label: 'Sistema', icon: Monitor }
  ];

  const TARGET_PAGE_OPTIONS: readonly { value: string; label: string; description: string }[] = [
    {
      value: '1',
      label: '1 página',
      description: 'Mais enxuto: a IA oculta o que for menos relevante.'
    },
    {
      value: '2',
      label: '2 páginas',
      description: 'Equilíbrio entre detalhe e objetividade.'
    },
    {
      value: 'none',
      label: 'Sem meta',
      description: 'A IA decide só pela relevância para a vaga.'
    }
  ];

  const targetPagesValue = (pages: TargetPages) => (pages === null ? 'none' : String(pages));
  const parseTargetPages = (value: string): TargetPages =>
    value === '1' ? 1 : value === '2' ? 2 : null;

  const settings = $derived(appState.settings);
  const health = $derived(appState.health);

  let savingTargetPages = $state(false);
  let optimisticTargetPages = $state<TargetPages | undefined>(undefined);
  let checkingHealth = $state(false);

  const activeTargetPages = $derived(
    optimisticTargetPages !== undefined
      ? optimisticTargetPages
      : (settings?.targetPages ?? DEFAULT_TARGET_PAGES)
  );
  const activeTargetOption = $derived(
    TARGET_PAGE_OPTIONS.find((opt) => opt.value === targetPagesValue(activeTargetPages)) ??
      TARGET_PAGE_OPTIONS[0]
  );

  const activeModelSummary = $derived.by(() => {
    if (!settings) return 'Carregando…';
    return settings.defaultModel === 'auto'
      ? 'Automático'
      : MODEL_INFO[settings.defaultModel].label;
  });

  async function updateTargetPages(nextValue: string) {
    if (!nextValue || savingTargetPages) return;
    const nextPages = parseTargetPages(nextValue);
    if (nextPages === activeTargetPages) return;
    optimisticTargetPages = nextPages;
    savingTargetPages = true;
    try {
      const updated = await api.updateSettings({ targetPages: nextPages });
      appState.setSettings(updated);
      toast.success('Tamanho-alvo atualizado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao atualizar tamanho-alvo.');
    } finally {
      optimisticTargetPages = undefined;
      savingTargetPages = false;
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

  onMount(() => {
    void Promise.all([appState.loadSettings(), appState.loadHealth()]).catch((err) => {
      toast.error(err instanceof Error ? err.message : 'Erro ao carregar configurações');
    });
  });
</script>

<div class="divide-border/75 divide-y">
  <!-- Theme row -->
  <div class="flex flex-col gap-3 pb-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
    <div class="min-w-0">
      <h3 class="text-foreground text-sm font-medium">Aparência</h3>
      <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
        Aplicada imediatamente e salva neste navegador.
      </p>
    </div>

    <ToggleGroup.Root
      type="single"
      value={themeStore.preference}
      onValueChange={(value) => {
        if (value) themeStore.setPreference(value as ThemePreference);
      }}
      aria-label="Tema da interface"
      class="bg-muted/80 border-border/60 shrink-0 self-start rounded-lg border p-0.5 sm:self-center"
    >
      {#each THEME_OPTIONS as option (option.value)}
        {@const Icon = option.icon}
        <ToggleGroup.Item
          value={option.value}
          size="sm"
          class="text-muted-foreground hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground h-7.5 gap-1.5 rounded-md! px-2.5 text-[0.8125rem] font-medium shadow-none transition-[background-color,color] duration-150 ease-out data-[state=on]:shadow-2xs"
        >
          <Icon class="size-3.5" aria-hidden="true" />
          {option.label}
        </ToggleGroup.Item>
      {/each}
    </ToggleGroup.Root>
  </div>

  <!-- Target resume length row -->
  <div class="space-y-2.5 py-5">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div class="min-w-0">
        <h3 class="text-foreground text-sm font-medium">Tamanho-alvo do currículo</h3>
        <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
          Estimativa usada pela IA ao propor cortes. O total real aparece no PDF.
        </p>
      </div>

      <ToggleGroup.Root
        type="single"
        value={targetPagesValue(activeTargetPages)}
        disabled={savingTargetPages}
        onValueChange={(value) => void updateTargetPages(value)}
        aria-label="Tamanho-alvo do currículo"
        class="bg-muted/80 border-border/60 shrink-0 self-start rounded-lg border p-0.5 sm:self-center"
      >
        {#each TARGET_PAGE_OPTIONS as option (option.value)}
          <ToggleGroup.Item
            value={option.value}
            size="sm"
            class="text-muted-foreground hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground h-7.5 rounded-md! px-2.5 text-[0.8125rem] font-medium shadow-none transition-[background-color,color] duration-150 ease-out data-[state=on]:shadow-2xs"
          >
            {option.label}
          </ToggleGroup.Item>
        {/each}
      </ToggleGroup.Root>
    </div>

    <p class="text-muted-foreground text-[0.8125rem]">{activeTargetOption.description}</p>
  </div>

  <!-- AI quick status row -->
  <div class="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
    <div class="min-w-0">
      <h3 class="text-foreground text-sm font-medium">Modelo e chaves de IA</h3>
      <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
        Modelo atual: <span class="text-foreground font-medium">{activeModelSummary}</span>
        {#if appState.apiKeyConfigured === false}
          · <span class="text-warning font-medium">Chave pendente</span>
        {:else if appState.apiKeyConfigured === true}
          · <span class="text-success font-medium">Chave configurada</span>
        {/if}
      </p>
    </div>

    <Button
      variant="outline"
      size="sm"
      class="shrink-0 self-start rounded-lg sm:self-center"
      onclick={() => void router.navigate('/settings/ai')}
    >
      Gerenciar
      <ChevronRight class="size-3.5" aria-hidden="true" />
    </Button>
  </div>

  <!-- Local infrastructure section -->
  <div class="pt-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-foreground text-sm font-medium">Infraestrutura local</h3>
        <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
          Armazenamento e exportação de arquivos neste computador.
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        class="rounded-lg"
        onclick={refreshHealth}
        disabled={checkingHealth}
      >
        <RefreshCw class={`size-3.5 ${checkingHealth ? 'animate-spin' : ''}`} aria-hidden="true" />
        Verificar agora
      </Button>
    </div>

    <dl class="divide-border/60 border-border/60 mt-4 divide-y border-t">
      <div class="flex items-center justify-between gap-4 py-3">
        <div class="min-w-0">
          <dt class="text-foreground text-sm font-medium">Banco SQLite</dt>
          <dd class="text-muted-foreground mt-0.5 font-mono text-xs">WAL Mode + Foreign Keys</dd>
        </div>
        <dd
          class="text-success inline-flex shrink-0 items-center gap-1.5 text-[0.8125rem] font-medium"
        >
          <CircleCheck class="size-4" aria-hidden="true" />
          Conectado
        </dd>
      </div>

      <div class="flex items-center justify-between gap-4 py-3">
        <div class="min-w-0">
          <dt class="text-foreground text-sm font-medium">LibreOffice Writer</dt>
          {#if health?.pdfExport.ok}
            <dd class="text-muted-foreground mt-0.5 truncate font-mono text-xs">
              {health.pdfExport.version}
            </dd>
          {:else}
            <dd class="text-warning mt-0.5 text-[0.8125rem]">
              Instale o LibreOffice Writer para gerar a prévia e baixar em PDF.
            </dd>
          {/if}
        </div>
        {#if health?.pdfExport.ok}
          <dd
            class="text-success inline-flex shrink-0 items-center gap-1.5 text-[0.8125rem] font-medium"
          >
            <CircleCheck class="size-4" aria-hidden="true" />
            Detectado
          </dd>
        {:else}
          <dd
            class="text-warning inline-flex shrink-0 items-center gap-1.5 text-[0.8125rem] font-medium"
          >
            <TriangleExclamationPoint class="size-4" aria-hidden="true" />
            Indisponível
          </dd>
        {/if}
      </div>
    </dl>
  </div>
</div>
