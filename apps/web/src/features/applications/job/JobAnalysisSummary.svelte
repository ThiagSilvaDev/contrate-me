<script lang="ts">
  import { ArrowRight } from '@lucide/svelte';
  import type { ApplicationDetail } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import StepActionBar from '../workspace/StepActionBar.svelte';
  import JobAnalysisDetails from './JobAnalysisDetails.svelte';

  interface Props {
    application: ApplicationDetail;
    analysis: NonNullable<ApplicationDetail['jobAnalysis']>;
    onGoToDiagnosis: () => void;
  }

  let { application, analysis, onGoToDiagnosis }: Props = $props();

  const requirementCount = $derived(
    analysis.mustHaveRequirements.length + analysis.niceToHaveRequirements.length
  );
</script>

<div class="space-y-4">
  <section aria-labelledby="job-analysis-title" class="panel p-5 sm:p-6">
    <h2 id="job-analysis-title" class="font-display text-foreground text-base font-bold">
      O que a vaga pede
    </h2>
    <div class={analysis.summary ? 'mt-2' : 'mt-4'}>
      <JobAnalysisDetails {analysis} />
    </div>
  </section>

  <StepActionBar>
    {#snippet start()}
      <span>
        <strong class="text-foreground font-semibold tabular-nums">{requirementCount}</strong>
        {requirementCount === 1 ? 'requisito extraído' : 'requisitos extraídos'} ·
        <strong class="text-foreground font-semibold tabular-nums"
          >{analysis.keywords.length}</strong
        >
        {analysis.keywords.length === 1 ? 'palavra-chave' : 'palavras-chave'}
      </span>
    {/snippet}
    {#snippet end()}
      <Button size="lg" class="rounded-xl px-4" onclick={onGoToDiagnosis}>
        {application.fitAssessment || application.tailoringPlan
          ? 'Ver diagnóstico'
          : 'Comparar com meu perfil'}
        <ArrowRight class="size-4" aria-hidden="true" />
      </Button>
    {/snippet}
  </StepActionBar>
</div>
