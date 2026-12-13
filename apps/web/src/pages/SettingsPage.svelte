<script lang="ts">
  import PageHeader from '../components/layout/PageHeader.svelte';
  import GeneralSettings from '../features/settings/GeneralSettings.svelte';
  import SectionOrderSettings from '../features/settings/SectionOrderSettings.svelte';
  import InstructionSkillsSettings from '../features/settings/InstructionSkillsSettings.svelte';
  import { router, type SettingsTab } from '../lib/router.svelte.js';

  import { appState } from '$lib/app-state.svelte.js';
  import { Badge } from '$lib/components/ui/badge/index.js';

  const ready = $derived(appState.health?.ok && appState.apiKeyConfigured === true);

  let { tab }: { tab: SettingsTab } = $props();

  const tabs = [
    { id: 'general', label: 'Geral', path: '/settings' },
    { id: 'section-order', label: 'Ordem das seções', path: '/settings/section-order' },
    { id: 'instruction-skills', label: 'Skills de IA', path: '/settings/instruction-skills' }
  ] as const;
</script>

<div class="mx-auto max-w-4xl space-y-6 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
  <PageHeader title="Configurações">
    {#snippet actions()}
      <Badge variant="outline" class={ready ? 'text-success' : 'text-muted-foreground'}>
        {#if appState.checkingSetup}
          Verificando ambiente…
        {:else if ready}
          Ambiente pronto
        {:else}
          Ambiente requer configuração
        {/if}
      </Badge>
    {/snippet}
  </PageHeader>

  <nav aria-label="Seções de configurações" class="border-border flex flex-wrap gap-2 border-b">
    {#each tabs as item (item.id)}
      <a
        href={item.path}
        aria-current={tab === item.id ? 'page' : undefined}
        onclick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          void router.navigate(item.path);
        }}
        class={[
          'hover:text-foreground -mb-px border-b-2 px-3 py-2 text-sm font-medium',
          tab === item.id
            ? 'border-primary text-primary'
            : 'text-muted-foreground border-transparent'
        ]}
      >
        {item.label}
      </a>
    {/each}
  </nav>

  {#if tab === 'section-order'}
    <SectionOrderSettings />
  {:else if tab === 'instruction-skills'}
    <InstructionSkillsSettings />
  {:else}
    <GeneralSettings />
  {/if}
</div>
