<script lang="ts">
  import { REVIEW_SECTIONS, type ImportReview } from '../state/import-review.js';
  import { listText, SECTION_TEXT } from './review-sections.js';

  let { review }: { review: ImportReview } = $props();

  const missing = $derived(
    REVIEW_SECTIONS.filter((section) => !review[section].length).filter(
      (section) => section !== 'skillCategories' || !review.knownSkills.length
    )
  );
</script>

{#if missing.length}
  <p class="text-muted-foreground text-sm">
    Não encontramos {listText(missing.map((section) => SECTION_TEXT[section].inline))}. Se você
    tiver, dá para adicionar depois no perfil.
  </p>
{/if}
