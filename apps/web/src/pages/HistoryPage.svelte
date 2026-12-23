<script lang="ts">
  import { Plus } from '@lucide/svelte';
  import PageHeader from '../layout/PageHeader.svelte';
  import HistorySection from '../features/applications/history/HistorySection.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { router, type HistoryTab } from '$lib/router.svelte.js';

  let { tab }: { tab: HistoryTab | null } = $props();
</script>

<div class="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
  <div class="space-y-6">
    <PageHeader
      title="Candidaturas"
      description="Gerencie suas candidaturas, acompanhe revisões e gere currículos em Word e PDF."
    >
      {#snippet actions()}
        <Button onclick={() => router.navigate('/applications/new')} size="lg" class="px-4">
          <Plus aria-hidden="true" />
          Nova candidatura
        </Button>
      {/snippet}
    </PageHeader>

    <HistorySection {tab} />
  </div>
</div>
