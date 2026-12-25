<script lang="ts">
  import { Plus } from '@lucide/svelte';
  import PageHeader from '../layout/PageHeader.svelte';
  import HistorySection from '../features/applications/history/HistorySection.svelte';
  import { appState } from '$lib/app-state.svelte.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import { router, type HistoryTab } from '$lib/router.svelte.js';

  let { tab }: { tab: HistoryTab | null } = $props();
  /** The empty list has the button for what comes first, which may not be a new application. */
  const isEmpty = $derived(appState.applicationsLoaded && !appState.applications.length);
</script>

<div class="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
  <div class="space-y-6">
    <PageHeader
      title="Candidaturas"
      description="Cada vaga com o currículo feito para ela, do rascunho à resposta da empresa."
    >
      {#snippet actions()}
        {#if !isEmpty}
          <Button onclick={() => router.navigate('/applications/new')} size="lg" class="px-4">
            <Plus aria-hidden="true" />
            Nova candidatura
          </Button>
        {/if}
      {/snippet}
    </PageHeader>

    <HistorySection {tab} />
  </div>
</div>
