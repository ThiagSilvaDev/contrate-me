<script lang="ts">
  import { tick } from 'svelte';
  import { Check, CircleAlert, LoaderCircle } from '@lucide/svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import type { CvImport } from '../state/cv-import.svelte.js';
  import type { ReviewTour } from '../state/review-tour.svelte.js';
  import ReviewBasics from './ReviewBasics.svelte';
  import ReviewMissing from './ReviewMissing.svelte';
  import ReviewNotices from './ReviewNotices.svelte';
  import ReviewSection from './ReviewSection.svelte';
  import SourceTextSheet from './SourceTextSheet.svelte';

  /** The review beside the page: one part at a time, in place of the whole list. */
  interface Props {
    flow: CvImport;
    tour: ReviewTour;
    onSave: () => void;
    onStartOver: () => void;
    onCancel: () => void;
    cancelLabel: string;
  }

  let { flow, tour, onSave, onStartOver, onCancel, cancelLabel }: Props = $props();

  let partArea = $state<HTMLElement>();

  /** Keeps clear of the button that floats above the form on small screens. */
  function showPart() {
    partArea?.focus({ preventScroll: true });
    partArea?.scrollIntoView?.({ block: 'start' });
  }

  function confirmPart() {
    if (tour.isLast) return onSave();
    if (tour.confirm()) void tick().then(showPart);
  }
</script>

{#if flow.review && flow.profile}
  {@const review = flow.review}
  <!-- Not a form: Enter in one of the many fields would save the whole import. -->
  <div class="space-y-6">
    <div class="flex flex-wrap items-center gap-2">
      <SourceTextSheet text={flow.sourceText} />
      <Button variant="ghost" size="sm" onclick={onStartOver} disabled={flow.saving}>
        Usar outro currículo
      </Button>
    </div>

    <ReviewNotices {review} />

    <nav aria-label="Partes do currículo">
      <ul class="flex flex-wrap gap-1.5">
        {#each tour.parts as part (part.id)}
          {@const isCurrent = part.id === tour.current?.id}
          <li class="max-w-full">
            <Button
              variant={isCurrent ? 'secondary' : 'ghost'}
              size="sm"
              class="max-w-full"
              aria-current={isCurrent ? 'step' : undefined}
              onclick={() => tour.open(part.id)}
            >
              {#if tour.hasError(part)}
                <CircleAlert class="text-danger" aria-hidden="true" />
              {:else if tour.isChecked(part.id)}
                <Check class="text-success" aria-hidden="true" />
              {/if}
              <span class="max-w-48 truncate">{part.label}</span>
              {#if tour.hasError(part)}
                <span class="sr-only">(falta corrigir)</span>
              {:else if tour.isChecked(part.id)}
                <span class="sr-only">(conferido)</span>
              {/if}
            </Button>
          </li>
        {/each}
      </ul>
    </nav>

    {#if tour.current}
      {@const part = tour.current}
      {#key part.id}
        <div
          bind:this={partArea}
          tabindex="-1"
          role="group"
          aria-label={part.label}
          class="scroll-mt-14 outline-none lg:scroll-mt-6"
        >
          {#if part.section === 'basics'}
            <ReviewBasics {flow} />
          {:else}
            <ReviewSection
              {flow}
              profile={flow.profile}
              section={part.section}
              onlyKey={part.itemKey}
            />
          {/if}
        </div>
      {/key}
    {/if}

    {#if tour.isLast}<ReviewMissing {review} />{/if}

    {#if flow.saveError}
      <ErrorAlert title="Nada foi salvo ainda" message={flow.saveError} />
    {/if}

    <div
      class="bg-background/95 border-border sticky bottom-0 z-10 -mx-1 space-y-2 border-t px-1 py-3 backdrop-blur"
    >
      <p class="text-muted-foreground text-xs" role="status">
        {tour.checkedCount} de {tour.parts.length}
        {tour.parts.length === 1 ? 'parte conferida' : 'partes conferidas'}. Nada entra no perfil
        antes de você salvar.
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <Button size="lg" class="h-10 px-5" onclick={confirmPart} aria-busy={flow.saving}>
          {#if flow.saving}
            <LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            Salvando…
          {:else}
            {tour.isLast ? 'Salvar no perfil' : 'Está certo'}
          {/if}
        </Button>
        {#if !tour.isLast}
          <Button
            variant="outline"
            size="lg"
            class="h-10 px-4"
            onclick={onSave}
            disabled={flow.saving}
          >
            Salvar tudo agora
          </Button>
        {/if}
        <Button
          variant="ghost"
          size="lg"
          class="h-10 px-4"
          onclick={onCancel}
          disabled={flow.saving}
        >
          {cancelLabel}
        </Button>
      </div>
    </div>
  </div>
{/if}
