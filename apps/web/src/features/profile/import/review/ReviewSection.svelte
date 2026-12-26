<script lang="ts">
  import type { FullProfile } from '@vitfolio/shared';
  import type { CvImport } from '../state/cv-import.svelte.js';
  import type { ReviewSection } from '../state/import-review.js';
  import ReviewItemCard from './ReviewItemCard.svelte';
  import { listText, SECTION_TEXT } from './review-sections.js';

  interface Props {
    flow: CvImport;
    profile: FullProfile;
    section: ReviewSection;
    /** Only this item of the section. */
    onlyKey?: string;
  }

  let { flow, profile, section, onlyKey }: Props = $props();

  const review = $derived(flow.review);
  const clearError = (key: string) => flow.clearError(key);
</script>

{#if review && (review[section].length || (section === 'skillCategories' && review.knownSkills.length))}
  <section aria-labelledby={`cv-import-section-${section}`} class="space-y-3">
    <h3 id={`cv-import-section-${section}`} class="section-title">
      {SECTION_TEXT[section].title}
    </h3>
    {#if section === 'skillCategories' && review.knownSkills.length}
      <p class="text-muted-foreground text-xs wrap-anywhere">
        Já estão no perfil: {listText(review.knownSkills)}.
      </p>
    {/if}
    <ul class="space-y-3">
      {#each review[section] as item, index (item.key)}
        {#if !onlyKey || item.key === onlyKey}
          <ReviewItemCard
            {section}
            bind:item={review[section][index]!}
            {profile}
            errors={flow.errors}
            onClearError={clearError}
          />
        {/if}
      {/each}
    </ul>
  </section>
{/if}
