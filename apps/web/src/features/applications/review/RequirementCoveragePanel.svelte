<script lang="ts">
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import { untrack } from 'svelte';
  import { ArrowRight, ChevronDown, EyeOff, Sparkles, Star } from '@lucide/svelte';
  import { fitMatchScore, type FitAssessment, type FitRequirement } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { getMatchPresentation } from '../presentation.js';
  import {
    countFit,
    keywordInstruction,
    requirementInstruction,
    resolveEvidence,
    sortRequirements,
    type EvidenceRef
  } from '../fit/fit-evidence.js';
  import { FIT_STATUS, PRIORITY_LABEL } from '../fit/fit-presentation.js';
  import type { KeywordCoverage } from './review-metrics.js';

  interface Props {
    fit: FitAssessment | null;
    /** Requirements an AI refinement already highlighted in this resume. */
    highlightedIds: Set<string>;
    evidenceIndex: Map<string, EvidenceRef>;
    /** Plan items that will be printed. */
    visibleIds: Set<string>;
    keywordCoverage: KeywordCoverage;
    onJumpTo: (targetId: string) => void;
    onAsk: (instruction: string) => void;
    onOpenDiagnosis: () => void;
  }

  let {
    fit,
    highlightedIds,
    evidenceIndex,
    visibleIds,
    keywordCoverage,
    onJumpTo,
    onAsk,
    onOpenDiagnosis
  }: Props = $props();

  const isVisible = (ref: EvidenceRef) =>
    ref.targetId === 'review-summary' || visibleIds.has(ref.id);

  const rows = $derived(
    sortRequirements(fit?.requirements ?? []).map((requirement) => {
      const evidence = resolveEvidence(requirement, evidenceIndex);
      const shown = evidence.filter(isVisible);
      // Proven in the profile, but every piece of evidence is hidden from this resume.
      const evidenceHidden =
        requirement.status !== 'missing' && evidence.length > 0 && !shown.length;
      // Once highlighted, what is left is a gap in the profile, which the review cannot fill.
      const highlighted =
        highlightedIds.has(requirement.id) && requirement.status !== 'missing' && !evidenceHidden;
      const pending =
        requirement.focus !== 'ignore' &&
        (evidenceHidden ||
          (!highlighted &&
            (requirement.status !== 'supported' || requirement.focus === 'highlight')));
      return { requirement, evidence, evidenceHidden, highlighted, pending };
    })
  );
  const pendingCount = $derived(rows.filter(({ pending }) => pending).length);
  let showAll = $state(false);
  // Opens on what still needs attention so it is not missed behind a collapsed header.
  let open = $state(untrack(() => pendingCount > 0));
  const visibleRows = $derived(
    showAll || pendingCount === 0 ? rows : rows.filter(({ pending }) => pending)
  );
  const score = $derived(fit ? fitMatchScore(fit) : null);
  const counts = $derived(countFit(fit?.requirements ?? []));

  function ask(row: (typeof rows)[number]) {
    onAsk(requirementInstruction(row.requirement, row.evidence));
  }

  const focusTag = (requirement: FitRequirement) =>
    requirement.focus === 'highlight'
      ? { icon: Star, label: 'Destacar', class: 'bg-primary/10 text-primary' }
      : requirement.focus === 'ignore'
        ? { icon: EyeOff, label: 'Ignorado', class: 'bg-muted text-muted-foreground' }
        : null;
</script>

<Collapsible.Root bind:open>
  <section aria-labelledby="coverage-title" class="panel @container">
    <header class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 sm:px-5">
      <Collapsible.Trigger
        class="group/coverage flex min-w-0 flex-1 cursor-pointer flex-wrap items-baseline gap-x-2 text-left text-xs"
      >
        <ChevronDown
          class="text-muted-foreground size-3.5 shrink-0 self-center transition-transform group-data-[state=open]/coverage:rotate-180"
          aria-hidden="true"
        />
        <span id="coverage-title" class="text-foreground text-sm font-semibold">Requisitos</span>
        {#if score !== null}
          {@const match = getMatchPresentation(score)}
          <span class={['text-sm font-bold tabular-nums', match.tone.text]}>{score}%</span>
          <span class="text-muted-foreground">{match.label}</span>
          {#if counts.required}
            <span class="text-muted-foreground"
              >· {counts.requiredProven}/{counts.required} obrigatórios</span
            >
          {/if}
        {:else}
          <span class="text-muted-foreground">Sem requisitos avaliáveis</span>
        {/if}
        {#if pendingCount}
          <span class="text-warning font-medium">
            · {pendingCount}
            {pendingCount === 1 ? 'pede atenção' : 'pedem atenção'}
          </span>
        {/if}
        {#if keywordCoverage.missing.length}
          <span class="text-muted-foreground">
            · {keywordCoverage.missing.length}
            {keywordCoverage.missing.length === 1
              ? 'palavra-chave ausente'
              : 'palavras-chave ausentes'}
          </span>
        {/if}
        <span class="sr-only">{open ? 'Recolher detalhes' : 'Ver detalhes'}</span>
      </Collapsible.Trigger>
      <Button variant="ghost" size="sm" class="h-7 text-xs" onclick={onOpenDiagnosis}>
        Diagnóstico
        <ArrowRight class="size-3.5" aria-hidden="true" />
      </Button>
    </header>

    <Collapsible.Content>
      <div class="border-border border-t">
        {#if fit?.strategySummary}
          <p class="text-foreground px-4 pt-2.5 text-sm wrap-anywhere sm:px-5">
            {fit.strategySummary}
          </p>
        {/if}
        {#if rows.length}
          <div class="flex items-center justify-between gap-2 px-4 pt-2.5 sm:px-5">
            <p class="text-muted-foreground text-xs">
              {#if pendingCount}
                <strong class="text-foreground">{pendingCount}</strong>
                {pendingCount === 1 ? 'requisito pede atenção' : 'requisitos pedem atenção'}.
              {:else}
                {rows.some(
                  ({ highlighted, requirement }) =>
                    highlighted && requirement.status !== 'supported'
                )
                  ? 'Nada a ajustar no currículo: os requisitos considerados estão comprovados ou já destacados.'
                  : 'Todos os requisitos considerados estão comprovados no currículo.'}
              {/if}
            </p>
            {#if pendingCount && pendingCount < rows.length}
              <button
                type="button"
                class="text-primary shrink-0 text-xs font-semibold hover:underline"
                aria-expanded={showAll}
                onclick={() => (showAll = !showAll)}
              >
                {showAll ? 'Só pendências' : `Ver todos (${rows.length})`}
              </button>
            {/if}
          </div>

          <ul class="divide-border divide-y px-4 sm:px-5">
            {#each visibleRows as row (row.requirement.id)}
              {@const status = FIT_STATUS[row.requirement.status]}
              {@const tag = focusTag(row.requirement)}
              <li
                class="flex flex-col gap-2 py-2.5 @xl:flex-row @xl:items-start @xl:justify-between"
              >
                <div class="flex min-w-0 flex-1 items-start gap-2">
                  <status.icon
                    class={['mt-0.5 size-4 shrink-0', status.text]}
                    aria-label={status.label}
                  />
                  <div class="min-w-0">
                    <p class="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-sm">
                      <span
                        class={[
                          'wrap-anywhere',
                          row.requirement.priority === 'required' && 'font-semibold'
                        ]}
                      >
                        {row.requirement.text}
                      </span>
                      <span class="text-muted-foreground text-[11px]">
                        {PRIORITY_LABEL[row.requirement.priority]}
                      </span>
                      {#if tag}
                        <span
                          class={[
                            'inline-flex items-center gap-1 rounded px-1.5 text-[11px] font-medium',
                            tag.class
                          ]}
                        >
                          <tag.icon class="size-3" aria-hidden="true" />
                          {tag.label}
                        </span>
                      {/if}
                    </p>
                    {#if row.evidence.length}
                      <ul class="mt-1 flex flex-wrap gap-1" aria-label="Evidências">
                        {#each row.evidence as ref (ref.id)}
                          {@const shown = isVisible(ref)}
                          <li>
                            <button
                              type="button"
                              onclick={() => onJumpTo(ref.targetId)}
                              title={shown ? ref.detail : `${ref.detail} (oculto neste currículo)`}
                              class={[
                                'max-w-64 truncate rounded-md border px-1.5 py-0.5 text-left text-[11px] transition',
                                shown
                                  ? 'border-success/30 bg-success/5 text-foreground hover:bg-success/10'
                                  : 'border-border text-muted-foreground hover:bg-muted border-dashed line-through'
                              ]}
                            >
                              {ref.label}
                            </button>
                          </li>
                        {/each}
                      </ul>
                    {/if}
                    {#if row.evidenceHidden}
                      <p class="text-warning mt-1 text-xs">
                        Comprovado no perfil, mas as evidências estão ocultas neste currículo.
                      </p>
                    {:else if row.highlighted}
                      <p class="text-primary mt-1 flex items-start gap-1 text-xs">
                        <Sparkles class="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                        <span>
                          Destacado pela IA neste currículo.
                          {#if row.requirement.status !== 'supported'}
                            Para comprová-lo por completo, adicione a experiência ao perfil pelo
                            diagnóstico.
                          {/if}
                        </span>
                      </p>
                    {:else if row.requirement.status === 'missing' && row.requirement.focus !== 'ignore'}
                      <p class="text-muted-foreground mt-0.5 text-xs">
                        Sem evidência no perfil. Adicione-a pelo diagnóstico se você tiver essa
                        experiência.
                      </p>
                    {/if}
                  </div>
                </div>
                {#if row.pending}
                  <button
                    type="button"
                    onclick={() => ask(row)}
                    aria-label={`Pedir à IA para destacar ${row.requirement.text}`}
                    title="Pedir à IA"
                    class="text-primary hover:bg-primary/10 inline-flex size-7 shrink-0 items-center justify-center self-start rounded-md transition"
                  >
                    <Sparkles class="size-3.5" aria-hidden="true" />
                  </button>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}

        {#if keywordCoverage.missing.length}
          <div class="border-border border-t px-4 py-2.5 sm:px-5">
            <p class="text-muted-foreground text-xs">Palavras-chave ausentes do texto:</p>
            <ul class="mt-1.5 flex flex-wrap gap-1.5">
              {#each keywordCoverage.missing as keyword (keyword)}
                <li>
                  <button
                    type="button"
                    onclick={() => onAsk(keywordInstruction(keyword))}
                    title="Pedir à IA que use esta palavra-chave onde o perfil já a comprova"
                    class="border-border text-muted-foreground hover:border-primary/40 hover:text-primary inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition"
                  >
                    <Sparkles class="size-3" aria-hidden="true" />
                    <span class="wrap-anywhere">{keyword}</span>
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    </Collapsible.Content>
  </section>
</Collapsible.Root>
