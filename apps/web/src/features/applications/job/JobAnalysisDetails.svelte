<script lang="ts">
  import { Check, ListChecks, Star, Tags } from '@lucide/svelte';
  import type { ApplicationDetail, JobRequirementItem } from '@contrate-me/shared';

  interface Props {
    analysis: NonNullable<ApplicationDetail['jobAnalysis']>;
    /** page: requirements beside a divided side column; sheet: one narrow column. */
    layout?: 'page' | 'sheet';
  }

  let { analysis, layout = 'page' }: Props = $props();

  const hasSideColumn = $derived(analysis.eligibility.length > 0 || analysis.keywords.length > 0);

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

{#snippet sectionTitle(title: string, count: number, id: string)}
  <h3 {id} class="text-foreground flex items-baseline gap-2 text-sm font-semibold">
    <span>{title}</span>
    <span class="text-muted-foreground text-xs font-medium tabular-nums">{count}</span>
  </h3>
{/snippet}

{#snippet requirementList(
  requirements: JobRequirementItem[],
  Marker: typeof Check,
  markerTone: string
)}
  <ul class="mt-3 space-y-2.5 text-sm leading-relaxed">
    {#each requirements as requirement, index (index)}
      <li class="flex items-start gap-2.5">
        <Marker class={`mt-1 size-4 shrink-0 ${markerTone}`} aria-hidden="true" />
        <span class="text-foreground/90 min-w-0 wrap-break-word">
          {#each keywordPattern ? requirement.text.split(keywordPattern) : [requirement.text] as part, partIndex (partIndex)}
            {#if partIndex % 2 === 1}<strong class="text-foreground font-semibold">{part}</strong
              >{:else}{part}{/if}
          {/each}
          {#if requirement.minYears}
            <span
              class="bg-accent text-accent-foreground ml-1 inline-block rounded-md px-1.5 py-px align-middle text-xs font-semibold"
            >
              {requirement.minYears}+ {requirement.minYears === 1 ? 'ano' : 'anos'}
            </span>
          {/if}
        </span>
      </li>
    {/each}
  </ul>
{/snippet}

<div class="min-w-0">
  {#if analysis.summary}
    <p class="text-muted-foreground max-w-3xl text-sm leading-relaxed">{analysis.summary}</p>
  {/if}

  <div
    class={[
      'grid gap-6',
      analysis.summary && 'border-border mt-5 border-t pt-5',
      layout === 'page' && hasSideColumn && 'lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-7'
    ]}
  >
    <div class="min-w-0 space-y-6">
      <section aria-labelledby={`job-must-have-${layout}`}>
        {@render sectionTitle(
          'Requisitos obrigatórios',
          analysis.mustHaveRequirements.length,
          `job-must-have-${layout}`
        )}
        {@render requirementList(analysis.mustHaveRequirements, Check, 'text-primary')}
      </section>

      <section aria-labelledby={`job-nice-to-have-${layout}`}>
        {@render sectionTitle(
          'Diferenciais',
          analysis.niceToHaveRequirements.length,
          `job-nice-to-have-${layout}`
        )}
        {#if analysis.niceToHaveRequirements.length > 0}
          {@render requirementList(analysis.niceToHaveRequirements, Star, 'text-muted-foreground')}
        {:else}
          <p class="text-muted-foreground mt-2 text-sm">Nenhum diferencial separado na vaga.</p>
        {/if}
      </section>
    </div>

    {#if hasSideColumn}
      <aside
        class={[
          'border-border min-w-0 space-y-5 border-t pt-5',
          layout === 'page' && 'lg:border-t-0 lg:border-l lg:pt-0 lg:pl-7'
        ]}
      >
        {#if analysis.eligibility.length > 0}
          <section
            aria-labelledby={`job-eligibility-${layout}`}
            class="border-warning/20 bg-warning/[0.08] rounded-lg border p-4"
          >
            <h3
              id={`job-eligibility-${layout}`}
              class="text-foreground flex items-center gap-2 text-sm font-semibold"
            >
              <ListChecks class="text-warning size-4 shrink-0" aria-hidden="true" />
              Confirme antes de se candidatar
            </h3>
            <p class="text-muted-foreground mt-1 text-xs leading-relaxed">
              Condições da vaga. Não entram na aderência nem na adaptação do currículo.
            </p>
            <ul class="mt-3 space-y-2 text-sm leading-snug">
              {#each analysis.eligibility as condition, index (index)}
                <li class="text-foreground/90 flex items-start gap-2">
                  <span class="bg-warning mt-2 size-1.5 shrink-0 rounded-full" aria-hidden="true"
                  ></span>
                  <span class="min-w-0 wrap-break-word">{condition}</span>
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        {#if analysis.keywords.length > 0}
          <section aria-labelledby={`job-keywords-${layout}`}>
            <h3
              id={`job-keywords-${layout}`}
              class="text-foreground flex items-center gap-2 text-sm font-semibold"
            >
              <Tags class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
              <span>Palavras-chave ATS</span>
              <span class="text-muted-foreground text-xs font-medium tabular-nums">
                {analysis.keywords.length}
              </span>
            </h3>
            <p class="text-muted-foreground mt-1 text-xs leading-relaxed">
              Termos identificados na vaga para orientar o currículo.
            </p>
            <ul class="mt-3 flex flex-wrap gap-1.5" aria-label="Palavras-chave da vaga">
              {#each analysis.keywords as keyword, index (index)}
                <li
                  class="border-border bg-muted/65 text-foreground/90 rounded-md border px-2.5 py-1 text-xs font-medium"
                >
                  {keyword}
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      </aside>
    {/if}
  </div>
</div>
