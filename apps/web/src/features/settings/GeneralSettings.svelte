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
  import { DEFAULT_TARGET_PAGES, MODEL_INFO, type TargetPages } from '@vitfolio/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as ToggleGroup from '$lib/components/ui/toggle-group/index.js';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { router, welcomePath } from '$lib/router.svelte.js';
  import { session } from '$lib/session.svelte.js';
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

  /** `ok` is null while the server has not answered. */
  const systemParts = $derived([
    {
      label: 'Banco de dados',
      ok: health?.database.ok ?? null,
      detail:
        health?.database.ok === false
          ? 'Não respondeu. Suas alterações podem não ser salvas.'
          : 'Seu perfil e suas candidaturas.'
    },
    {
      label: 'Exportação em PDF',
      ok: health?.pdfExport.ok ?? null,
      detail:
        health?.pdfExport.ok === false
          ? session.isAdmin
            ? 'Instale o LibreOffice Writer no servidor. O Word continua disponível.'
            : 'O download em Word continua disponível.'
          : session.isAdmin && health?.pdfExport.version
            ? health.pdfExport.version
            : 'Prévia e download dos currículos em PDF.'
    }
  ]);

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
      if (h.ok && h.pdfExport.ok) toast.success('Tudo funcionando.');
      else toast.error('Há um problema. Veja os detalhes na lista.');
    } catch {
      toast.error('Não foi possível verificar o sistema.');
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
      <h3 class="text-foreground text-sm font-medium">Modelo de IA</h3>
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

  <!-- The welcome, for whoever skipped it or wants to see it again -->
  <div class="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
    <div class="min-w-0">
      <h3 class="text-foreground text-sm font-medium">Boas-vindas</h3>
      <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
        Ver de novo a apresentação. O que já está no seu perfil continua lá.
      </p>
    </div>

    <Button
      variant="outline"
      size="sm"
      class="shrink-0 self-start rounded-lg sm:self-center"
      onclick={() => void router.navigate(welcomePath())}
    >
      Abrir <span class="sr-only">as boas-vindas</span>
      <ChevronRight class="size-3.5" aria-hidden="true" />
    </Button>
  </div>

  <!-- What the app depends on, as the server last reported it -->
  <div class="pt-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-foreground text-sm font-medium">Status do sistema</h3>
        <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">
          O que o app usa para guardar seus dados e gerar os arquivos.
        </p>
      </div>
      <Button variant="outline" size="sm" onclick={refreshHealth} disabled={checkingHealth}>
        <RefreshCw class={`size-3.5 ${checkingHealth ? 'animate-spin' : ''}`} aria-hidden="true" />
        {checkingHealth ? 'Verificando…' : 'Verificar agora'}
      </Button>
    </div>

    <ul class="divide-border/60 border-border/60 mt-4 divide-y border-t">
      {#each systemParts as part (part.label)}
        <li class="flex items-center justify-between gap-4 py-3">
          <div class="min-w-0">
            <p class="text-foreground text-sm font-medium">{part.label}</p>
            <p class="text-muted-foreground mt-0.5 text-[0.8125rem]">{part.detail}</p>
          </div>
          <span
            class={[
              'inline-flex shrink-0 items-center gap-1.5 text-[0.8125rem] font-medium',
              part.ok === null ? 'text-muted-foreground' : part.ok ? 'text-success' : 'text-warning'
            ]}
          >
            {#if part.ok}
              <CircleCheck class="size-4" aria-hidden="true" />
            {:else if part.ok === false}
              <TriangleExclamationPoint class="size-4" aria-hidden="true" />
            {/if}
            {part.ok === null ? 'Não verificado' : part.ok ? 'Funcionando' : 'Indisponível'}
          </span>
        </li>
      {/each}
    </ul>
  </div>
</div>
