<script lang="ts">
  import { LoaderCircle } from '@lucide/svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import type { CvImport } from '../state/cv-import.svelte.js';
  import { REVIEW_SECTIONS } from '../state/import-review.js';
  import ReviewBasics from './ReviewBasics.svelte';
  import ReviewMissing from './ReviewMissing.svelte';
  import ReviewNotices from './ReviewNotices.svelte';
  import ReviewSection from './ReviewSection.svelte';
  import SourceTextSheet from './SourceTextSheet.svelte';

  interface Props {
    flow: CvImport;
    onSave: () => void;
    onStartOver: () => void;
    onCancel: () => void;
    cancelLabel: string;
  }

  let { flow, onSave, onStartOver, onCancel, cancelLabel }: Props = $props();

  const errorCount = $derived(Object.keys(flow.errors).length);
</script>

{#if flow.review && flow.profile}
  {@const review = flow.review}
  <!-- Not a form: Enter in one of the many fields would save the whole import. -->
  <div class="space-y-8">
    <div class="flex flex-wrap items-center gap-2">
      <SourceTextSheet text={flow.sourceText} />
      <Button variant="ghost" size="sm" onclick={onStartOver} disabled={flow.saving}>
        Usar outro currículo
      </Button>
    </div>

    <ReviewNotices {review} />
    <ReviewBasics {flow} />
    {#each REVIEW_SECTIONS as section (section)}
      <ReviewSection {flow} profile={flow.profile} {section} />
    {/each}
    <ReviewMissing {review} />

    {#if flow.saveError}
      <ErrorAlert title="Nada foi salvo ainda" message={flow.saveError} />
    {/if}

    <div
      class="bg-background/95 border-border sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 border-t px-1 py-3 backdrop-blur"
    >
      <p class="text-muted-foreground min-w-0 text-xs" role="status">
        {#if errorCount}
          <span class="text-danger font-medium">
            {errorCount === 1 ? 'Falta corrigir 1 campo.' : `Falta corrigir ${errorCount} campos.`}
          </span>
        {/if}
        O que já está no seu perfil não é apagado.
      </p>
      <div class="flex items-center gap-2">
        <Button variant="outline" onclick={onCancel} disabled={flow.saving}>{cancelLabel}</Button>
        <Button onclick={onSave} aria-busy={flow.saving}>
          {#if flow.saving}
            <LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            Salvando…
          {:else}
            Salvar no perfil
          {/if}
        </Button>
      </div>
    </div>
  </div>
{/if}
