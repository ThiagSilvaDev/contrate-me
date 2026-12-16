<script lang="ts">
  import type { ApplicationDetail, ChatCommand } from '@contrate-me/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import FitScoreSummary from './FitScoreSummary.svelte';
  import { FIT_STATUS, hasAnswersOutsideProfile, requirementGroups } from './fit-presentation.js';

  /** The job tab: the posting, its requirements against the profile, and what to confirm. */
  interface Props {
    application: ApplicationDetail;
    analysis: NonNullable<ApplicationDetail['jobAnalysis']>;
    running: boolean;
    /** Why the AI cannot run; null when it can. */
    blockedReason: string | null;
    onCommand: (command: ChatCommand) => void;
    onEditJob: () => void;
  }

  let { application, analysis, running, blockedReason, onCommand, onEditJob }: Props = $props();

  const fit = $derived(application.fitAssessment ?? null);
  const groups = $derived(requirementGroups(analysis, fit));
  const meta = $derived(
    [analysis.company, analysis.seniority, analysis.location].filter(Boolean).join(' · ')
  );
  const aiDisabled = $derived(running || Boolean(blockedReason));
</script>

<div class="min-w-0 space-y-6">
  <header class="space-y-2">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 class="text-foreground text-base leading-snug font-semibold wrap-break-word">
          {analysis.title || application.jobTitle}
        </h2>
        {#if meta}
          <p class="text-muted-foreground mt-0.5 text-[13px]">{meta}</p>
        {/if}
      </div>
      <Button size="sm" variant="outline" disabled={aiDisabled} onclick={onEditJob}>
        Editar vaga
      </Button>
    </div>
    {#if blockedReason}
      <p class="text-muted-foreground text-xs">{blockedReason}</p>
    {/if}
    {#if analysis.summary}
      <p class="text-foreground text-sm leading-relaxed">{analysis.summary}</p>
    {/if}
  </header>

  {#if fit}
    <FitScoreSummary
      {fit}
      titleId="chat-fit-title"
      answersOutsideProfile={hasAnswersOutsideProfile(application.evidenceQuestions)}
    />
  {/if}

  {#each groups as group (group.priority)}
    <section aria-labelledby={`job-requirements-${group.priority}`}>
      <h3
        id={`job-requirements-${group.priority}`}
        class="text-foreground mb-2 text-sm font-semibold"
      >
        {group.title}
      </h3>
      <ul class="space-y-2.5">
        {#each group.rows as { key, text, minYears, assessment } (key)}
          {@const status = assessment && FIT_STATUS[assessment.status]}
          {@const Icon = status?.icon}
          <li class="flex items-start gap-2 text-sm" data-requirement-status={assessment?.status}>
            {#if Icon}
              <Icon class={['mt-0.5 size-4 shrink-0', status?.text]} aria-hidden="true" />
            {:else}
              <span class="text-muted-foreground shrink-0" aria-hidden="true">•</span>
            {/if}
            <div class="min-w-0 flex-1">
              <p class="text-foreground wrap-break-word">
                {text}
                {#if minYears}
                  <span class="text-muted-foreground whitespace-nowrap">
                    · {minYears}+ {minYears === 1 ? 'ano' : 'anos'}
                  </span>
                {/if}
                {#if assessment?.focus === 'highlight'}
                  <Badge variant="secondary" class="ml-1">Destacar</Badge>
                {:else if assessment?.focus === 'ignore'}
                  <Badge variant="outline" class="ml-1">Ignorado</Badge>
                {/if}
              </p>
              {#if assessment && status}
                <p class="text-muted-foreground text-[13px] wrap-break-word">
                  {status.label}{assessment.note ? ` · ${assessment.note}` : ''}
                </p>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/each}

  {#if fit}
    <div class="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={aiDisabled}
        onclick={() => onCommand('reassess')}
      >
        Refazer diagnóstico
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={aiDisabled}
        onclick={() => onCommand('ask_questions')}
      >
        Buscar novas perguntas
      </Button>
    </div>
  {/if}

  {#if analysis.eligibility.length}
    <section aria-labelledby="job-eligibility">
      <h3 id="job-eligibility" class="text-foreground text-sm font-semibold">
        Confirme antes de se candidatar
      </h3>
      <p class="text-muted-foreground mt-0.5 text-[13px]">
        Condições da vaga. Não entram na aderência nem no currículo.
      </p>
      <ul class="text-foreground mt-2 list-disc space-y-1.5 pl-5 text-sm">
        {#each analysis.eligibility as condition, index (index)}
          <li class="wrap-break-word">{condition}</li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if analysis.keywords.length}
    <section aria-labelledby="job-keywords">
      <h3 id="job-keywords" class="text-foreground text-sm font-semibold">
        Palavras-chave da vaga
      </h3>
      <p class="text-muted-foreground mt-1 text-sm leading-relaxed wrap-break-word">
        {analysis.keywords.join(' · ')}
      </p>
    </section>
  {/if}
</div>
