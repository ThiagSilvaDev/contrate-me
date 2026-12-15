<script lang="ts">
  import type { Snippet } from 'svelte';
  import {
    formatPeriod,
    normalizeSectionOrder,
    RESUME_SECTION_LABELS,
    type DensityPreset,
    type ResumeSectionKey,
    type TailoredResumeData
  } from '@contrate-me/shared';
  import type { PreviewChange, PreviewHighlights } from './preview-highlights.js';

  interface Props {
    data: TailoredResumeData;
    sectionOrder: ResumeSectionKey[];
    density?: DensityPreset;
    highlights?: PreviewHighlights;
    onSelectHighlight?: (change: PreviewChange) => void;
  }

  let { data, sectionOrder, density = 'normal', highlights, onSelectHighlight }: Props = $props();

  const compact = $derived(density === 'compact');
  const orderedSections = $derived(normalizeSectionOrder(sectionOrder));

  function joinParts(values: (string | undefined)[], separator = ' | '): string {
    return values
      .map((value) => (value ?? '').trim())
      .filter(Boolean)
      .join(separator);
  }

  function highlightClass(kind: PreviewChange['kind']): string {
    return kind === 'edited'
      ? 'border-l-2 border-primary/65 bg-primary/8 hover:bg-primary/14 focus-visible:ring-primary/30'
      : 'border-l-2 border-success/65 bg-success/8 hover:bg-success/14 focus-visible:ring-success/30';
  }

  function handleHighlightKeydown(event: KeyboardEvent, change: PreviewChange): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelectHighlight?.(change);
  }

  const contacts = $derived(
    joinParts([data.basics.email, data.basics.phone, data.basics.location])
  );
  const links = $derived(
    joinParts([data.basics.linkedinUrl, data.basics.githubUrl, data.basics.portfolioUrl])
  );
  const hasSummary = $derived(Boolean(data.basics.summary.trim()));
  const hasSkillsSection = $derived(data.skillCategories.length > 0 || data.languages.length > 0);
  const hasAnyContent = $derived(
    Boolean(
      data.basics.fullName.trim() ||
        data.basics.headline.trim() ||
        contacts ||
        links ||
        hasSummary ||
        data.experiences.length ||
        data.projects.length ||
        hasSkillsSection ||
        data.educations.length ||
        data.certifications.length
    )
  );

  function hasSection(key: ResumeSectionKey): boolean {
    switch (key) {
      case 'summary':
        return hasSummary;
      case 'experiences':
        return data.experiences.length > 0;
      case 'projects':
        return data.projects.length > 0;
      case 'skills':
        return hasSkillsSection;
      case 'educations':
        return data.educations.length > 0;
      case 'certifications':
        return data.certifications.length > 0;
    }
  }

  const visibleSections = $derived(orderedSections.filter(hasSection));
  const languagesLine = $derived(
    data.languages.length > 0
      ? `Idiomas: ${data.languages
          .map((entry) => joinParts([entry.name, entry.proficiency], ' – '))
          .join(', ')}`
      : ''
  );
</script>

{#snippet interactive(change: PreviewChange | null | undefined, content: Snippet)}
  {#if change}
    <!--
      A native <button> may only hold phrasing content, but the highlighted blocks
      contain headings and paragraphs, so this is a div with button semantics.
      The visible content stays the accessible name; the cue is appended for
      screen readers instead of replacing it via aria-label.
    -->
    <div
      role="button"
      tabindex="0"
      title={change.label}
      data-preview-change={change.kind}
      data-preview-target={change.targetId}
      onclick={() => onSelectHighlight?.(change)}
      onkeydown={(event) => handleHighlightKeydown(event, change)}
      class={[
        '-mx-1.5 block w-[calc(100%+0.75rem)] cursor-pointer rounded-r-sm px-1.5 py-0.5 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none',
        highlightClass(change.kind)
      ]}
    >
      {@render content()}
      <span class="sr-only"> ({change.label})</span>
    </div>
  {:else}
    {@render content()}
  {/if}
{/snippet}

<article
  aria-label="Documento do currículo"
  data-density={density}
  class={[
    'border-border bg-card text-card-foreground w-full rounded-lg border wrap-break-word',
    compact
      ? 'px-4 py-4 text-[11.5px] leading-[1.35] sm:px-5 sm:py-5'
      : 'px-5 py-5 text-[12.5px] leading-[1.45] sm:px-7 sm:py-6'
  ]}
>
  {#if !hasAnyContent}
    <p class="text-muted-foreground py-12 text-center text-xs">
      Preencha seu Perfil Mestre para visualizar a prévia do currículo.
    </p>
  {:else}
    <header class={compact ? 'space-y-0.5' : 'space-y-1'}>
      {#if data.basics.fullName.trim()}
        {#snippet nameBlock()}
          <h3
            class={[
              'text-foreground font-bold tracking-tight',
              compact ? 'text-[17px] leading-snug' : 'text-[19px] leading-snug'
            ]}
          >
            {data.basics.fullName}
          </h3>
        {/snippet}
        {@render interactive(highlights?.basicsName, nameBlock)}
      {/if}

      {#if data.basics.headline.trim()}
        {#snippet headlineBlock()}
          <p class="text-foreground">{data.basics.headline}</p>
        {/snippet}
        {@render interactive(highlights?.headline, headlineBlock)}
      {/if}

      {#if contacts || links}
        {#snippet contactBlock()}
          <div class={['text-muted-foreground', compact ? 'text-[10.5px]' : 'text-[11px]']}>
            {#if contacts}
              <p>{contacts}</p>
            {/if}
            {#if links}
              <p class="wrap-anywhere">{links}</p>
            {/if}
          </div>
        {/snippet}
        {@render interactive(highlights?.basicsContact, contactBlock)}
      {/if}
    </header>

    {#each visibleSections as sectionKey (sectionKey)}
      <section class={compact ? 'mt-2.5' : 'mt-3.5'} data-preview-section={sectionKey}>
        <h4
          class={[
            'border-border/80 text-foreground border-b pb-0.5 font-bold',
            compact ? 'mb-1 text-[12.5px]' : 'mb-1.5 text-[13.5px]'
          ]}
        >
          {RESUME_SECTION_LABELS[sectionKey]}
        </h4>

        {#if sectionKey === 'summary'}
          {#snippet summaryBlock()}
            <p class="whitespace-pre-line">{data.basics.summary}</p>
          {/snippet}
          {@render interactive(highlights?.summary, summaryBlock)}
        {:else if sectionKey === 'experiences'}
          <div class={compact ? 'space-y-2' : 'space-y-2.5'}>
            {#each data.experiences as exp (exp.id)}
              {@const expHeader = joinParts([exp.role, exp.company])}
              {@const expMeta = joinParts([
                formatPeriod(exp.startDate, exp.endDate, { isCurrent: exp.isCurrent }),
                exp.location
              ])}
              {@const headerChange = highlights?.experienceHeaders.get(exp.id)}
              {@const bulletChanges = highlights?.experienceBullets.get(exp.id)}
              <div>
                {#snippet expHeaderBlock()}
                  <div>
                    {#if expHeader}
                      <p class="text-foreground font-bold">{expHeader}</p>
                    {/if}
                    {#if exp.subtitle?.trim()}
                      <p class="text-foreground/90 italic">{exp.subtitle}</p>
                    {/if}
                    {#if expMeta}
                      <p class="text-muted-foreground">{expMeta}</p>
                    {/if}
                  </div>
                {/snippet}
                {@render interactive(headerChange, expHeaderBlock)}

                {#if exp.bullets.length > 0}
                  <ul class={['mt-1 pl-2', compact ? 'space-y-0.5' : 'space-y-1']}>
                    {#each exp.bullets as bullet, idx (`${exp.id}-${idx}`)}
                      {@const change = bulletChanges?.[idx] ?? null}
                      <li>
                        {#snippet bulletContent()}
                          <span class="flex items-start gap-1.5">
                            <span aria-hidden="true" class="shrink-0 select-none">•</span>
                            <span class="min-w-0 flex-1 whitespace-pre-line">{bullet}</span>
                          </span>
                        {/snippet}
                        {@render interactive(change, bulletContent)}
                      </li>
                    {/each}
                  </ul>
                {/if}
              </div>
            {/each}
          </div>
        {:else if sectionKey === 'projects'}
          <div class={compact ? 'space-y-2' : 'space-y-2.5'}>
            {#each data.projects as proj (proj.id)}
              {@const projMeta = joinParts([
                proj.roleOrContext,
                formatPeriod(proj.startDate, proj.endDate, { isCurrent: proj.isCurrent })
              ])}
              {@const projLinks = joinParts([...new Set([proj.url, proj.repoUrl])])}
              {@const headerChange = highlights?.projectHeaders.get(proj.id)}
              {@const bulletChanges = highlights?.projectBullets.get(proj.id)}
              <div>
                {#snippet projHeaderBlock()}
                  <div>
                    <p class="text-foreground font-bold">{proj.name}</p>
                    {#if projMeta}
                      <p class="text-muted-foreground">{projMeta}</p>
                    {/if}
                    {#if proj.techStack.length > 0}
                      <p class="text-foreground/90">{proj.techStack.join(', ')}</p>
                    {/if}
                    {#if projLinks}
                      <p class="text-muted-foreground wrap-anywhere">{projLinks}</p>
                    {/if}
                  </div>
                {/snippet}
                {@render interactive(headerChange, projHeaderBlock)}

                {#if proj.bullets.length > 0}
                  <ul class={['mt-1 pl-2', compact ? 'space-y-0.5' : 'space-y-1']}>
                    {#each proj.bullets as bullet, idx (`${proj.id}-${idx}`)}
                      {@const change = bulletChanges?.[idx] ?? null}
                      <li>
                        {#snippet bulletContent()}
                          <span class="flex items-start gap-1.5">
                            <span aria-hidden="true" class="shrink-0 select-none">•</span>
                            <span class="min-w-0 flex-1 whitespace-pre-line">{bullet}</span>
                          </span>
                        {/snippet}
                        {@render interactive(change, bulletContent)}
                      </li>
                    {/each}
                  </ul>
                {/if}
              </div>
            {/each}
          </div>
        {:else if sectionKey === 'skills'}
          <div class={compact ? 'space-y-0.5' : 'space-y-1'}>
            {#each data.skillCategories as category (category.id)}
              {@const change = highlights?.skillCategories.get(category.id)}
              {#snippet skillBlock()}
                <p>
                  <span class="font-medium">{category.name}:</span>
                  {category.skills.join(', ')}
                </p>
              {/snippet}
              {@render interactive(change, skillBlock)}
            {/each}
            {#if languagesLine}
              {#snippet languagesBlock()}
                <p>{languagesLine}</p>
              {/snippet}
              {@render interactive(highlights?.languages, languagesBlock)}
            {/if}
          </div>
        {:else if sectionKey === 'educations'}
          <div class={compact ? 'space-y-1.5' : 'space-y-2'}>
            {#each data.educations as edu (edu.id)}
              {@const eduTitle = joinParts([edu.degree, edu.fieldOfStudy], ' – ')}
              {@const eduMeta = joinParts([
                edu.institution,
                formatPeriod(edu.startDate, edu.endDate)
              ])}
              {@const change = highlights?.educations.get(edu.id)}
              {#snippet eduBlock()}
                <div>
                  {#if eduTitle}
                    <p class="text-foreground font-bold">{eduTitle}</p>
                  {/if}
                  {#if eduMeta}
                    <p class="text-muted-foreground">{eduMeta}</p>
                  {/if}
                </div>
              {/snippet}
              {@render interactive(change, eduBlock)}
            {/each}
          </div>
        {:else if sectionKey === 'certifications'}
          <div class={compact ? 'space-y-1.5' : 'space-y-2'}>
            {#each data.certifications as cert (cert.id)}
              {@const certMeta = joinParts([cert.issuer, cert.issueDate, cert.url])}
              {@const change = highlights?.certifications.get(cert.id)}
              {#snippet certBlock()}
                <div>
                  <p class="text-foreground font-bold">{cert.name}</p>
                  {#if certMeta}
                    <p class="text-muted-foreground wrap-anywhere">{certMeta}</p>
                  {/if}
                </div>
              {/snippet}
              {@render interactive(change, certBlock)}
            {/each}
          </div>
        {/if}
      </section>
    {/each}
  {/if}
</article>
