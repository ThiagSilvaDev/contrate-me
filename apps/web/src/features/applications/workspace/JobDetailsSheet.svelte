<script lang="ts">
  import type { ApplicationDetail } from '@contrate-me/shared';
  import * as Sheet from '$lib/components/ui/sheet/index.js';
  import JobAnalysisDetails from '../job/JobAnalysisDetails.svelte';

  interface Props {
    open: boolean;
    application: ApplicationDetail;
    analysis: NonNullable<ApplicationDetail['jobAnalysis']>;
  }

  let { open = $bindable(false), application, analysis }: Props = $props();

  const subtitle = $derived(
    [analysis.company || application.companyName, analysis.seniority, analysis.location]
      .filter(Boolean)
      .join(' · ')
  );
</script>

<!-- The job posting stays one click away from every step of the workspace. -->
<Sheet.Root bind:open>
  <Sheet.Content side="right" class="w-full gap-0 overflow-y-auto sm:max-w-lg">
    <Sheet.Header class="border-border bg-popover sticky top-0 z-10 border-b pr-12">
      <Sheet.Title class="font-display text-lg leading-snug font-bold">
        {analysis.title || application.jobTitle}
      </Sheet.Title>
      {#if subtitle}
        <Sheet.Description>{subtitle}</Sheet.Description>
      {/if}
    </Sheet.Header>
    <div class="p-4 sm:p-6">
      <JobAnalysisDetails {analysis} layout="sheet" />
    </div>
  </Sheet.Content>
</Sheet.Root>
