<script lang="ts">
  import {
    Activity,
    Cpu,
    KeyRound,
    ListOrdered,
    SlidersHorizontal,
    Sparkles,
    UsersRound,
    X
  } from '@lucide/svelte';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { session } from '$lib/session.svelte.js';
  import { router, type SettingsTab } from '$lib/router.svelte.js';
  import AdminSettings from '../features/admin/AdminSettings.svelte';
  import PeopleSettings from '../features/admin/PeopleSettings.svelte';
  import AiSettings from '../features/settings/AiSettings.svelte';
  import GeneralSettings from '../features/settings/GeneralSettings.svelte';
  import InstructionSkillsSettings from '../features/settings/InstructionSkillsSettings.svelte';
  import SectionOrderSettings from '../features/settings/SectionOrderSettings.svelte';
  import UsageSettings from '../features/settings/UsageSettings.svelte';

  interface Props {
    tab: SettingsTab;
    onClose: () => void;
  }

  let { tab, onClose }: Props = $props();

  let contentPane = $state<HTMLElement>();

  const ready = $derived(appState.health?.ok && appState.apiKeyConfigured === true);
  const missingApiKey = $derived(appState.apiKeyConfigured === false);
  /** The tab where a missing key can be solved. */
  const keyTab = $derived(session.isAdmin ? 'admin' : 'ai');
  const confirmOpen = $derived(Boolean(confirmDialog.current));

  /** Shown to everyone; `adminTabs` only to admins, whom alone the API answers there. */
  const personalTabs = [
    { id: 'general', label: 'Geral', path: '/settings', icon: SlidersHorizontal },
    { id: 'ai', label: 'Modelo de IA', path: '/settings/ai', icon: Cpu },
    { id: 'usage', label: 'Uso de IA', path: '/settings/usage', icon: Activity },
    {
      id: 'section-order',
      label: 'Ordem das seções',
      path: '/settings/section-order',
      icon: ListOrdered
    },
    {
      id: 'instruction-skills',
      label: 'Skills de IA',
      path: '/settings/instruction-skills',
      icon: Sparkles
    }
  ] as const;
  const adminTabs = [
    { id: 'people', label: 'Pessoas e limites', path: '/settings/people', icon: UsersRound },
    { id: 'admin', label: 'Chaves e orçamento', path: '/settings/admin', icon: KeyRound }
  ] as const;
  const tabs = $derived(session.isAdmin ? [...personalTabs, ...adminTabs] : personalTabs);

  const activeTab = $derived(tabs.find((item) => item.id === tab) ?? personalTabs[0]);

  $effect.pre(() => {
    void tab;
    contentPane?.scrollTo({ top: 0, behavior: 'instant' });
  });

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && !confirmOpen) {
      onClose();
    }
  }

  function handleTabClick(event: MouseEvent, path: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void router.navigate(path);
  }
</script>

<Dialog.Root open={true} onOpenChange={handleOpenChange}>
  <Dialog.Content
    showCloseButton={false}
    escapeKeydownBehavior={confirmOpen ? 'ignore' : 'close'}
    interactOutsideBehavior={confirmOpen ? 'ignore' : 'close'}
    class="border-border bg-card text-card-foreground flex h-[min(90dvh,740px)] w-[calc(100%-1rem)] max-w-full flex-col gap-0 overflow-hidden rounded-2xl border p-0 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.28)] ring-0 sm:w-[calc(100%-2rem)] sm:max-w-4xl md:h-[min(680px,86dvh)] md:flex-row dark:shadow-[0_24px_64px_-16px_rgba(0,0,0,0.72)]"
  >
    <Dialog.Title class="sr-only">Configurações: {activeTab.label}</Dialog.Title>
    <Dialog.Description class="sr-only">
      Gerencie aparência, modelo de IA, uso, ordem das seções e skills de IA.
    </Dialog.Description>

    <!-- Mobile header + horizontal category strip -->
    <div
      class="border-border/80 flex shrink-0 items-center justify-between border-b px-4 py-3 md:hidden"
    >
      <span class="font-display text-foreground text-base font-semibold tracking-[-0.02em]">
        Configurações
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        class="text-muted-foreground hover:text-foreground rounded-lg"
        aria-label="Fechar configurações"
        onclick={onClose}
      >
        <X class="size-4" aria-hidden="true" />
      </Button>
    </div>

    <nav
      aria-label="Seções de configurações"
      class="border-border/80 bg-muted/35 flex shrink-0 [scrollbar-width:none] items-center gap-1 overflow-x-auto border-b px-3 py-2 md:hidden"
    >
      {#each tabs as item (item.id)}
        {@const Icon = item.icon}
        {@const isActive = activeTab.id === item.id}
        <a
          href={item.path}
          aria-current={isActive ? 'page' : undefined}
          onclick={(event) => handleTabClick(event, item.path)}
          class={[
            'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.8125rem] font-medium whitespace-nowrap transition-[background-color,color] duration-150 ease-out',
            isActive
              ? 'bg-card text-foreground ring-border/70 shadow-2xs ring-1'
              : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
          ]}
        >
          <Icon class={['size-3.5 shrink-0', isActive && 'text-primary']} aria-hidden="true" />
          <span>{item.label}</span>
          {#if item.id === keyTab && missingApiKey}
            <span class="bg-warning size-1.5 rounded-full" aria-hidden="true"></span>
          {/if}
        </a>
      {/each}
    </nav>

    <!-- Desktop left navigation rail -->
    <aside
      class="border-border/80 bg-muted/45 dark:bg-muted/25 hidden w-[228px] shrink-0 flex-col border-r md:flex"
    >
      <div class="px-4 pt-5 pb-3">
        <span
          class="font-display text-foreground text-[0.9375rem] font-semibold tracking-[-0.02em]"
        >
          Configurações
        </span>
      </div>

      <nav aria-label="Seções de configurações" class="flex-1 overflow-y-auto px-2.5 pb-3">
        <ul class="space-y-0.5">
          {#each tabs as item (item.id)}
            {@const Icon = item.icon}
            {@const isActive = activeTab.id === item.id}
            <li>
              <a
                href={item.path}
                aria-current={isActive ? 'page' : undefined}
                onclick={(event) => handleTabClick(event, item.path)}
                class={[
                  'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-[background-color,color] duration-150 ease-out',
                  isActive
                    ? 'bg-card text-foreground ring-border/70 dark:bg-accent/50 shadow-2xs ring-1'
                    : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                ]}
              >
                <Icon
                  class={[
                    'size-4 shrink-0 transition-colors duration-150',
                    isActive ? 'text-primary' : 'opacity-80'
                  ]}
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1 truncate">{item.label}</span>
                {#if item.id === keyTab && missingApiKey}
                  <span
                    class="bg-warning size-1.5 shrink-0 rounded-full"
                    title="Chave de API pendente"
                    aria-hidden="true"
                  ></span>
                {/if}
              </a>
            </li>
          {/each}
        </ul>
      </nav>

      <div class="border-border/70 border-t px-4 py-3">
        <div class="flex items-center gap-2 text-[0.8125rem]">
          {#if appState.checkingSetup}
            <span class="bg-muted-foreground/50 size-1.5 shrink-0 rounded-full" aria-hidden="true"
            ></span>
            <span class="text-muted-foreground truncate">Verificando ambiente…</span>
          {:else if ready}
            <span class="bg-success size-1.5 shrink-0 rounded-full" aria-hidden="true"></span>
            <span class="text-muted-foreground truncate">Ambiente pronto</span>
          {:else}
            <span class="bg-warning size-1.5 shrink-0 rounded-full" aria-hidden="true"></span>
            <span class="text-muted-foreground truncate">Requer configuração</span>
          {/if}
        </div>
      </div>
    </aside>

    <!-- Right content column -->
    <section class="bg-card flex min-h-0 min-w-0 flex-1 flex-col">
      <header
        class="border-border/80 hidden shrink-0 items-center justify-between gap-4 border-b px-7 py-4 md:flex"
      >
        <h2 class="font-display text-foreground text-[1.125rem] font-semibold tracking-[-0.02em]">
          {activeTab.label}
        </h2>
        <Button
          variant="ghost"
          size="icon-sm"
          class="text-muted-foreground hover:text-foreground rounded-lg"
          aria-label="Fechar configurações"
          onclick={onClose}
        >
          <X class="size-4" aria-hidden="true" />
        </Button>
      </header>

      <div
        bind:this={contentPane}
        class="min-h-0 flex-1 [scrollbar-width:thin] overflow-y-auto px-5 py-5 sm:px-7 sm:py-6"
      >
        {#if activeTab.id === 'ai'}
          <AiSettings />
        {:else if activeTab.id === 'usage'}
          <UsageSettings />
        {:else if activeTab.id === 'section-order'}
          <SectionOrderSettings />
        {:else if activeTab.id === 'instruction-skills'}
          <InstructionSkillsSettings />
        {:else if activeTab.id === 'people'}
          <PeopleSettings />
        {:else if activeTab.id === 'admin'}
          <AdminSettings />
        {:else}
          <GeneralSettings />
        {/if}
      </div>
    </section>
  </Dialog.Content>
</Dialog.Root>
