<script lang="ts">
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { ArrowRight, Check, CircleCheck, ExternalLink, ListChecks, Star } from '@lucide/svelte';
  import type { ApplicationDetail, JobRequirementItem } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';

  interface Props {
    application: ApplicationDetail;
    analysis: NonNullable<ApplicationDetail['jobAnalysis']>;
    onGoToDiagnosis: () => void;
  }

  let { application, analysis, onGoToDiagnosis }: Props = $props();

  const keywordPattern = $derived.by(() => {
    const keywords = analysis.keywords
      .map((keyword) => keyword.trim())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .map((keyword) => keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

    if (!keywords.length) return null;

    const wordCharacters = '[\\p{L}\\p{M}\\p{N}_+#]';
    return new RegExp(`(?<!${wordCharacters})(${keywords.join('|')})(?!${wordCharacters})`, 'iu');
  });
</script>

{#snippet requirementList(
  requirements: JobRequirementItem[],
  Marker: typeof Check,
  markerTone: string
)}
  <ul class="text-muted-foreground mt-3 flex flex-col gap-3 text-sm leading-snug">
    {#each requirements as requirement, index (index)}
      <li class="flex items-start gap-2">
        <Marker class={`mt-px size-4 shrink-0 ${markerTone}`} aria-hidden="true" />
        <span class="min-w-0 wrap-break-word">
          {#each keywordPattern ? requirement.text.split(keywordPattern) : [requirement.text] as part, partIndex (partIndex)}
            {#if partIndex % 2 === 1}<strong class="font-semibold">{part}</strong>{:else}{part}{/if}
          {/each}
          {#if requirement.minYears}
            <Badge
              variant="secondary"
              class="bg-accent text-accent-foreground ml-1 h-auto px-1.5 align-middle text-[10px] font-semibold"
            >
              {requirement.minYears}+ {requirement.minYears === 1 ? 'ano' : 'anos'}
            </Badge>
          {/if}
        </span>
      </li>
    {/each}
  </ul>
{/snippet}

<div class="border-border bg-card rounded-2xl border p-6">
  <div class="border-border flex flex-wrap items-start justify-between gap-4 border-b pb-4">
    <div class="min-w-0">
      <div class="flex flex-wrap items-center gap-2">
        <Badge class="bg-success/10 text-success h-auto gap-1.5 px-2.5 py-0.5 font-semibold">
          <CircleCheck class="h-3.5 w-3.5" aria-hidden="true" />
          Vaga analisada
        </Badge>
        {#if application.jobUrl}
          <a
            href={application.jobUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary inline-flex items-center gap-1 text-xs font-medium hover:underline"
          >
            Ver vaga original
            <ExternalLink class="h-3 w-3" aria-hidden="true" />
          </a>
        {/if}
      </div>
      <h3 class="text-foreground mt-2 text-xl font-semibold">
        {analysis.title}
      </h3>
      <p class="text-muted-foreground mt-0.5 text-sm">
        {[analysis.company, analysis.seniority, analysis.location].filter(Boolean).join(' • ')}
      </p>
    </div>

    <Button class="rounded-xl" onclick={onGoToDiagnosis}>
      {application.fitAssessment || application.tailoringPlan
        ? 'Ver diagnóstico'
        : 'Comparar com meu perfil'}
      <ArrowRight class="size-4" aria-hidden="true" />
    </Button>
  </div>

  {#if analysis.summary}
    <p class="text-muted-foreground mt-4 text-sm leading-relaxed">
      {analysis.summary}
    </p>
  {/if}

  <div class="mt-5 grid grid-cols-1 gap-5">
    <div class="border-border bg-muted/70 rounded-xl border p-4">
      <div class="border-border flex items-center justify-between gap-2 border-b pb-2">
        <h4 class="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          Requisitos Obrigatórios
        </h4>
        <Badge
          variant="secondary"
          class="bg-accent text-accent-foreground h-auto px-2 text-[10px] font-semibold"
        >
          {analysis.mustHaveRequirements.length}
        </Badge>
      </div>
      {@render requirementList(analysis.mustHaveRequirements, Check, 'text-primary')}
    </div>

    <div class="border-border bg-muted/70 rounded-xl border p-4">
      <div class="border-border flex items-center justify-between gap-2 border-b pb-2">
        <h4 class="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          Diferenciais / Desejáveis
        </h4>
        <Badge
          variant="secondary"
          class="bg-muted text-muted-foreground h-auto px-2 text-[10px] font-semibold"
        >
          {analysis.niceToHaveRequirements.length}
        </Badge>
      </div>
      {#if analysis.niceToHaveRequirements.length > 0}
        {@render requirementList(analysis.niceToHaveRequirements, Star, 'text-muted-foreground')}
      {:else}
        <p class="text-muted-foreground mt-2 text-xs">Nenhum requisito desejável separado.</p>
      {/if}
    </div>

    {#if analysis.eligibility.length > 0}
      <div class="border-border bg-muted/70 rounded-xl border p-4">
        <div class="border-border flex items-center justify-between gap-2 border-b pb-2">
          <h4 class="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            Condições da vaga
          </h4>
          <Badge
            variant="secondary"
            class="bg-muted text-muted-foreground h-auto px-2 text-[10px] font-semibold"
          >
            {analysis.eligibility.length}
          </Badge>
        </div>
        <p class="text-muted-foreground mt-2 text-xs">
          Confirme se você atende antes de se candidatar. Essas condições não entram no score de
          aderência nem na adaptação do currículo.
        </p>
        <ul class="text-muted-foreground mt-3 flex flex-col gap-3 text-sm leading-snug">
          {#each analysis.eligibility as condition, index (index)}
            <li class="flex items-start gap-2">
              <ListChecks class="text-muted-foreground mt-px size-4 shrink-0" aria-hidden="true" />
              <span class="min-w-0 wrap-break-word">{condition}</span>
            </li>
          {/each}
        </ul>
      </div>
    {/if}
  </div>

  {#if analysis.keywords.length > 0}
    <div class="mt-5">
      <h4 class="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        Palavras-chave ATS Identificadas ({analysis.keywords.length})
      </h4>
      <div class="mt-2 flex flex-wrap gap-1.5">
        {#each analysis.keywords as kw, idx (idx)}
          <span
            class="border-primary/25 bg-primary/10 text-primary rounded-lg border px-2.5 py-1 font-mono text-xs font-medium"
          >
            {kw}
          </span>
        {/each}
      </div>
    </div>
  {/if}
</div>
