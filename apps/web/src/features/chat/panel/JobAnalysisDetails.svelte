<script lang="ts">
  import { SlidersHorizontal } from '@lucide/svelte';
  import {
    normalizeLookupKey,
    requirementQuestion,
    type ApplicationDetail,
    type ApplicationSource,
    type ChatCommand,
    type RequirementFocus
  } from '@vitfolio/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import SourceSelect from '../../applications/SourceSelect.svelte';
  import DeclareEvidenceDialog from '../dialogs/DeclareEvidenceDialog.svelte';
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
    onFocus: (requirementId: string, focus: RequirementFocus) => void;
    /** The priorities changed after the draft, which does not follow them yet. */
    prioritiesPending: boolean;
    onApplyPriorities: () => void;
    onDeclare: (requirementId: string, answer: string) => void;
    onSource: (source: ApplicationSource | null) => Promise<void>;
  }

  let {
    application,
    analysis,
    running,
    blockedReason,
    onCommand,
    onEditJob,
    onFocus,
    prioritiesPending,
    onApplyPriorities,
    onDeclare,
    onSource
  }: Props = $props();

  const FOCUS_OPTIONS: { value: RequirementFocus; label: string }[] = [
    { value: 'highlight', label: 'Destacar no currículo' },
    { value: 'normal', label: 'Normal' },
    { value: 'ignore', label: 'Deixar de lado' }
  ];

  let declareOpen = $state(false);
  /** The requirement being told about; kept while the dialog closes. */
  let declaring = $state<{ id: string; text: string } | null>(null);

  function declaredAnswer(requirement: string): string {
    const key = normalizeLookupKey(requirementQuestion(requirement));
    const question = application.evidenceQuestions?.questions.find(
      (item) => normalizeLookupKey(item.question) === key
    );
    return question?.answer ?? '';
  }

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
    <SourceSelect value={application.source} onchange={onSource} />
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

  {#if prioritiesPending}
    <div
      class="border-border flex flex-wrap items-center gap-2 rounded-lg border p-3 text-[13px]"
      role="status"
    >
      <p class="text-foreground min-w-40 flex-1">
        O currículo ainda não segue as novas prioridades.
      </p>
      <Button size="sm" variant="outline" disabled={aiDisabled} onclick={onApplyPriorities}>
        Aplicar ao currículo
      </Button>
    </div>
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
                {@const answer = declaredAnswer(text)}
                {#if answer}
                  <p class="text-foreground mt-1 text-[13px] wrap-break-word">
                    <span class="font-medium">Você contou:</span>
                    {answer}
                  </p>
                {/if}
                {#if application.evidenceQuestions && (answer || assessment.status !== 'supported')}
                  <Button
                    size="sm"
                    variant="ghost"
                    class="text-muted-foreground -ml-2 px-2 text-xs"
                    aria-label={`${answer ? 'Editar resposta' : 'Tenho essa experiência'}: ${text}`}
                    disabled={aiDisabled}
                    onclick={() => {
                      declaring = { id: key, text };
                      declareOpen = true;
                    }}
                  >
                    {answer ? 'Editar resposta' : 'Tenho essa experiência'}
                  </Button>
                {/if}
              {/if}
            </div>
            {#if assessment}
              <DropdownMenu.Root>
                <DropdownMenu.Trigger
                  class="text-muted-foreground hover:bg-muted hover:text-foreground flex size-8 shrink-0 items-center justify-center rounded-md disabled:opacity-50"
                  aria-label={`Prioridade de ${text}`}
                  title="Prioridade"
                  disabled={running}
                >
                  <SlidersHorizontal class="size-4" aria-hidden="true" />
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align="end" class="w-auto min-w-48">
                  <DropdownMenu.RadioGroup
                    value={assessment.focus}
                    onValueChange={(value) => {
                      if (value && value !== assessment.focus) {
                        onFocus(key, value as RequirementFocus);
                      }
                    }}
                  >
                    {#each FOCUS_OPTIONS as option (option.value)}
                      <DropdownMenu.RadioItem value={option.value} closeOnSelect>
                        {option.label}
                      </DropdownMenu.RadioItem>
                    {/each}
                  </DropdownMenu.RadioGroup>
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            {/if}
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

{#if declaring}
  {@const { id, text } = declaring}
  <DeclareEvidenceDialog
    bind:open={declareOpen}
    requirement={text}
    answer={declaredAnswer(text)}
    hasPlan={Boolean(application.tailoringPlan)}
    disabled={aiDisabled}
    onSave={(answer) => onDeclare(id, answer)}
  />
{/if}
