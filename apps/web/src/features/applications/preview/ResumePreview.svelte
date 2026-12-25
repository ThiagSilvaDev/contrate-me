<script lang="ts">
  import type { Snippet } from 'svelte';
  import {
    formatPeriod,
    normalizeSectionOrder,
    RESUME_SECTION_LABELS,
    type DensityPreset,
    type ResumeSectionKey,
    type TailoredResumeData
  } from '@vitfolio/shared';
  import type { PreviewParts } from './preview-parts.js';
  import { Pencil } from '@lucide/svelte';
  import type { PreviewItem, PreviewMarks } from '../../chat/panel/preview-marks.js';

  interface Props {
    data: TailoredResumeData;
    sectionOrder: ResumeSectionKey[];
    density?: DensityPreset;
    /** Items the user can point at; the latest changes are tinted. */
    marks?: PreviewMarks;
    selectedItemId?: string | null;
    onSelectItem?: (item: PreviewItem) => void;
    /** Whole parts of the page to point at, in place of `marks`. */
    parts?: PreviewParts;
    /** Draws the name and the main sections that are still empty, as blank lines. */
    placeholders?: boolean;
  }

  let {
    data,
    sectionOrder,
    density = 'normal',
    marks,
    selectedItemId = null,
    onSelectItem,
    parts,
    placeholders = false
  }: Props = $props();

  const compact = $derived(density === 'compact');
  const orderedSections = $derived(normalizeSectionOrder(sectionOrder));

  function joinParts(values: (string | undefined)[], separator = ' | '): string {
    return values
      .map((value) => (value ?? '').trim())
      .filter(Boolean)
      .join(separator);
  }

  function markClass(item: PreviewItem): string {
    if (item.itemId === selectedItemId) {
      return 'border-l-2 border-primary bg-primary/12 ring-1 ring-primary/30';
    }
    return item.changed
      ? 'border-l-2 border-success/65 bg-success/8 hover:bg-success/14 hover:ring-1 hover:ring-success/50'
      : 'border-l-2 border-transparent hover:bg-muted/60 hover:ring-1 hover:ring-foreground/25';
  }

  function handleMarkKeydown(event: KeyboardEvent, item: PreviewItem): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelectItem?.(item);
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

  /** Widths, in percent, of the blank lines that stand for a section. */
  const BLANK_LINES: Partial<Record<ResumeSectionKey, number[]>> = {
    experiences: [58, 94, 88, 74],
    skills: [82, 54],
    educations: [68, 42]
  };
  const visibleSections = $derived(
    orderedSections.filter((key) => hasSection(key) || (placeholders && key in BLANK_LINES))
  );
  const languagesLine = $derived(
    data.languages.length > 0
      ? `Idiomas: ${data.languages
          .map((entry) => joinParts([entry.name, entry.proficiency], ' – '))
          .join(', ')}`
      : ''
  );
</script>

{#snippet interactive(item: PreviewItem | null | undefined, content: Snippet)}
  {#if item && onSelectItem}
    <!--
      A native <button> may only hold phrasing content, but the marked blocks
      contain headings and paragraphs, so this is a div with button semantics.
      The visible content stays the accessible name; the cue is appended for
      screen readers instead of replacing it via aria-label.
    -->
    <div
      role="button"
      tabindex="0"
      title={item.editable
        ? 'Clique para pedir um ajuste, perguntar ou editar'
        : 'Clique para pedir um ajuste ou perguntar'}
      aria-pressed={item.itemId === selectedItemId}
      data-preview-item={item.itemId}
      data-preview-changed={item.changed || undefined}
      onclick={() => onSelectItem?.(item)}
      onkeydown={(event) => handleMarkKeydown(event, item)}
      class={[
        'group/mark focus-visible:ring-ring relative -mx-1.5 block w-[calc(100%+0.75rem)] cursor-pointer rounded-r-sm px-1.5 py-0.5 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none',
        markClass(item)
      ]}
    >
      {@render content()}
      <!-- Sits in the page margin, so it neither moves nor covers the text. -->
      <Pencil
        class="text-foreground absolute top-1 left-full size-3.5 pl-0.5 opacity-0 group-hover/mark:opacity-100 group-focus-visible/mark:opacity-100 group-aria-pressed/mark:opacity-100 pointer-coarse:opacity-50"
        aria-hidden="true"
      />
      {#if item.changed}<span class="sr-only"> (alterado na última mudança)</span>{/if}
    </div>
  {:else}
    {@render content()}
  {/if}
{/snippet}

{#snippet part(id: string, content: Snippet)}
  {#if parts?.ids.has(id)}
    {@const selected = parts.selectedId === id}
    <!-- A div for the same reason as above. -->
    <div
      role="button"
      tabindex="0"
      aria-pressed={selected}
      data-preview-part={id}
      onclick={() => parts.onSelect(id)}
      onkeydown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        parts.onSelect(id);
      }}
      class={[
        'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 focus-visible:ring-ring -mx-2 cursor-pointer rounded-md px-2 py-1 transition-colors focus-visible:ring-2 focus-visible:outline-none motion-safe:duration-500',
        selected
          ? 'bg-primary/8 ring-primary ring-2'
          : 'hover:bg-muted/60 hover:ring-input hover:ring-1'
      ]}
    >
      {@render content()}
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
  {#if !hasAnyContent && !placeholders}
    <p class="text-muted-foreground py-12 text-center text-xs">
      Preencha seu Perfil mestre para visualizar a prévia do currículo.
    </p>
  {:else}
    {#snippet pageHeader()}
      <header class={compact ? 'space-y-0.5' : 'space-y-1'}>
        {#if data.basics.fullName.trim()}
          {#snippet nameBlock()}
            <h2
              class={[
                'text-foreground font-bold tracking-tight',
                compact ? 'text-[17px] leading-snug' : 'text-[19px] leading-snug'
              ]}
            >
              {data.basics.fullName}
            </h2>
          {/snippet}
          {@render nameBlock()}
        {:else if placeholders}
          <p class="text-muted-foreground text-[19px] leading-snug font-bold tracking-tight">
            Seu nome
          </p>
        {/if}

        {#if data.basics.headline.trim()}
          {#snippet headlineBlock()}
            <p class="text-foreground">{data.basics.headline}</p>
          {/snippet}
          {@render interactive(marks?.headline, headlineBlock)}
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
          {@render contactBlock()}
        {/if}
      </header>
    {/snippet}
    {@render part('basics', pageHeader)}

    {#each visibleSections as sectionKey (sectionKey)}
      <section class={compact ? 'mt-2.5' : 'mt-3.5'} data-preview-section={sectionKey}>
        <h3
          class={[
            'border-border/80 text-foreground border-b pb-0.5 font-bold',
            compact ? 'mb-1 text-[12.5px]' : 'mb-1.5 text-[13.5px]'
          ]}
        >
          {RESUME_SECTION_LABELS[sectionKey]}
        </h3>

        {#if !hasSection(sectionKey)}
          <div class="space-y-2 py-1.5" aria-hidden="true">
            {#each BLANK_LINES[sectionKey] ?? [] as width, index (index)}
              <div class="bg-muted h-2 rounded-full" style:width={`${width}%`}></div>
            {/each}
          </div>
        {:else if sectionKey === 'summary'}
          {#snippet summaryBlock()}
            <p class="whitespace-pre-line">{data.basics.summary}</p>
          {/snippet}
          {#snippet summaryPart()}
            {@render interactive(marks?.summary, summaryBlock)}
          {/snippet}
          {@render part('basics', summaryPart)}
        {:else if sectionKey === 'experiences'}
          <div class={compact ? 'space-y-2' : 'space-y-2.5'}>
            {#each data.experiences as exp (exp.id)}
              {@const expHeader = joinParts([exp.role, exp.company])}
              {@const expMeta = joinParts([
                formatPeriod(exp.startDate, exp.endDate, { isCurrent: exp.isCurrent }),
                exp.location
              ])}
              {@const bulletMarks = marks?.experienceBullets.get(exp.id)}
              {#snippet expRecord()}
                <div data-preview-record={exp.id}>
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
                  {@render expHeaderBlock()}

                  {#if exp.bullets.length > 0}
                    <ul class={['mt-1 pl-2', compact ? 'space-y-0.5' : 'space-y-1']}>
                      {#each exp.bullets as bullet, idx (`${exp.id}-${idx}`)}
                        {@const mark = bulletMarks?.[idx] ?? null}
                        <li>
                          {#snippet bulletContent()}
                            <span class="flex items-start gap-1.5">
                              <span aria-hidden="true" class="shrink-0 select-none">•</span>
                              <span class="min-w-0 flex-1 whitespace-pre-line">{bullet}</span>
                            </span>
                          {/snippet}
                          {@render interactive(mark, bulletContent)}
                        </li>
                      {/each}
                    </ul>
                  {/if}
                </div>
              {/snippet}
              {@render part(exp.id, expRecord)}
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
              {@const bulletMarks = marks?.projectBullets.get(proj.id)}
              {#snippet projRecord()}
                <div data-preview-record={proj.id}>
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
                  {@render projHeaderBlock()}

                  {#if proj.bullets.length > 0}
                    <ul class={['mt-1 pl-2', compact ? 'space-y-0.5' : 'space-y-1']}>
                      {#each proj.bullets as bullet, idx (`${proj.id}-${idx}`)}
                        {@const mark = bulletMarks?.[idx] ?? null}
                        <li>
                          {#snippet bulletContent()}
                            <span class="flex items-start gap-1.5">
                              <span aria-hidden="true" class="shrink-0 select-none">•</span>
                              <span class="min-w-0 flex-1 whitespace-pre-line">{bullet}</span>
                            </span>
                          {/snippet}
                          {@render interactive(mark, bulletContent)}
                        </li>
                      {/each}
                    </ul>
                  {/if}
                </div>
              {/snippet}
              {@render part(proj.id, projRecord)}
            {/each}
          </div>
        {:else if sectionKey === 'skills'}
          <div class={compact ? 'space-y-0.5' : 'space-y-1'}>
            {#if data.skillCategories.length}
              {#snippet skillsPart()}
                <div class={compact ? 'space-y-0.5' : 'space-y-1'}>
                  {#each data.skillCategories as category (category.id)}
                    {@const mark = marks?.skillCategories.get(category.id)}
                    {#snippet skillBlock()}
                      <p>
                        <span class="font-medium">{category.name}:</span>
                        {category.skills.join(', ')}
                      </p>
                    {/snippet}
                    {@render interactive(mark, skillBlock)}
                  {/each}
                </div>
              {/snippet}
              {@render part('skillCategories', skillsPart)}
            {/if}
            {#if languagesLine}
              {#snippet languagesBlock()}
                <p data-preview-record="languages">{languagesLine}</p>
              {/snippet}
              {@render part('languages', languagesBlock)}
            {/if}
          </div>
        {:else if sectionKey === 'educations'}
          {#snippet educationsPart()}
            <div class={compact ? 'space-y-1.5' : 'space-y-2'}>
              {#each data.educations as edu (edu.id)}
                {@const eduTitle = joinParts([edu.degree, edu.fieldOfStudy], ' – ')}
                {@const eduMeta = joinParts([
                  edu.institution,
                  formatPeriod(edu.startDate, edu.endDate)
                ])}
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
                {@render eduBlock()}
              {/each}
            </div>
          {/snippet}
          {@render part('educations', educationsPart)}
        {:else if sectionKey === 'certifications'}
          {#snippet certificationsPart()}
            <div class={compact ? 'space-y-1.5' : 'space-y-2'}>
              {#each data.certifications as cert (cert.id)}
                {@const certMeta = joinParts([cert.issuer, cert.issueDate, cert.url])}
                {#snippet certBlock()}
                  <div>
                    <p class="text-foreground font-bold">{cert.name}</p>
                    {#if certMeta}
                      <p class="text-muted-foreground wrap-anywhere">{certMeta}</p>
                    {/if}
                  </div>
                {/snippet}
                {@render certBlock()}
              {/each}
            </div>
          {/snippet}
          {@render part('certifications', certificationsPart)}
        {/if}
      </section>
    {/each}
  {/if}
</article>
