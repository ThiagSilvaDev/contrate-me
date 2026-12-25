<script lang="ts">
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import type { FullProfile, TailoredResumeData } from '@vitfolio/shared';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { registerUnsavedGuard } from '$lib/unsaved-guard.svelte.js';
  import ChooseStep from './ChooseStep.svelte';
  import ProcessingStep from './ProcessingStep.svelte';
  import { readCvFile } from './read/read-cv-file.js';
  import { fieldId } from './review/review-sections.js';
  import GuidedReview from './review/GuidedReview.svelte';
  import ReviewStep from './review/ReviewStep.svelte';
  import LivePage from '../live-page/LivePage.svelte';
  import { CvImport, type CvImportMode } from './state/cv-import.svelte.js';
  import { buildReviewPage } from './state/review-page.js';
  import { ReviewTour } from './state/review-tour.svelte.js';

  /*
   * The whole import of a CV, for any screen to embed: it knows no route, uses headings from
   * h2 down and asks before losing what was reviewed.
   */
  interface Props {
    /** The import was saved. `appState.profile` already has the new profile. */
    onDone: (profile: FullProfile) => void;
    /** The person gave up; what was not saved is already discarded. */
    onCancel: () => void;
    cancelLabel?: string;
    /** Whether the choice opens on the file or on the text field. */
    startMode?: CvImportMode;
    /** A file already chosen, to read at once. */
    startFile?: File;
    /** Shows this page beside the import, until the review fills it, one part at a time. */
    besidePage?: TailoredResumeData;
    /** What comes before the heading. */
    intro?: Snippet;
  }

  let {
    onDone,
    onCancel,
    cancelLabel = 'Cancelar',
    startMode,
    startFile,
    besidePage,
    intro
  }: Props = $props();

  let heading = $state<HTMLElement>();

  const flow = new CvImport(
    {
      readFile: readCvFile,
      draft: (text, signal) => api.draftProfileImport(text, signal),
      loadProfile: () => appState.loadProfile(),
      save: (input) => api.saveProfileImport(input)
    },
    {
      focusStep: () => {
        if (flow.step === 'review') tour.restart();
        void tick().then(() => heading?.focus());
      },
      focusField: (key) => {
        tour.openFor(key);
        void tick().then(() => document.getElementById(fieldId(key))?.focus());
      }
    },
    untrack(() => startMode)
  );

  const tour = new ReviewTour(flow);

  const page = $derived(
    besidePage &&
      (flow.review && flow.profile ? buildReviewPage(flow.review, flow.profile) : besidePage)
  );
  const pageParts = $derived(
    flow.review
      ? {
          ids: new Set(tour.parts.map(({ id }) => id)),
          selectedId: tour.current?.id ?? null,
          onSelect: (id: string) => tour.open(id)
        }
      : undefined
  );

  const discardOptions = {
    title: 'Sair sem salvar?',
    message: 'O que você revisou até aqui não vai para o perfil.',
    confirmLabel: 'Sair sem salvar',
    cancelLabel: 'Continuar'
  };

  /** Once the save is on its way, leaving does not call it back. */
  const savingOptions = {
    title: 'Ainda estamos salvando',
    message:
      'Se você sair agora, o que revisou pode ser salvo mesmo assim. Espere só mais um instante para ter certeza.',
    confirmLabel: 'Sair assim mesmo',
    cancelLabel: 'Esperar'
  };

  const TITLES = $derived({
    choose: flow.mode === 'file' ? 'Escolha o seu currículo' : 'Cole o texto aqui',
    processing: 'Preparando o seu currículo',
    review: 'Confira o que encontramos'
  });
  const DESCRIPTIONS = $derived({
    choose:
      flow.mode === 'file'
        ? 'Pode ser o que você já usa hoje. Nós organizamos as informações para você.'
        : 'Pode ser o do seu currículo ou o do seu perfil no LinkedIn. Nós organizamos para você.',
    processing: '',
    review: besidePage
      ? 'Uma parte por vez. Se preferir, escolha um trecho na própria página.'
      : 'Corrija o que precisar e desmarque o que não quiser no perfil.'
  });

  let isGone = false;

  async function save() {
    const profile = await flow.save();
    if (profile) appState.setProfile(profile);
    if (isGone) return;
    // The question about leaving has its answer now: go when it is saved, stay to see the error.
    if (confirmDialog.current?.title === savingOptions.title) {
      if (profile) confirmDialog.confirm();
      else confirmDialog.cancel();
    }
    if (profile) onDone(profile);
  }

  async function discard(options: typeof discardOptions): Promise<boolean> {
    if (flow.isDirty && !(await confirmDialog.ask(options))) return false;
    flow.reset();
    return true;
  }

  async function cancel() {
    if (await discard(discardOptions)) onCancel();
  }

  async function startOver() {
    const restarted = await discard({
      ...discardOptions,
      title: 'Usar outro currículo?',
      confirmLabel: 'Usar outro'
    });
    if (restarted) await tick().then(() => heading?.focus());
  }

  onMount(() => {
    if (startFile) void flow.chooseFile(startFile);
    const unregister = registerUnsavedGuard({
      isDirty: () => flow.isDirty,
      confirm: () => (flow.saving ? savingOptions : discardOptions)
    });
    return () => {
      isGone = true;
      unregister();
      flow.reset();
    };
  });
</script>

{#snippet steps()}
  <div class="space-y-5">
    <div>
      <h2
        bind:this={heading}
        tabindex="-1"
        class="font-display text-foreground text-lg font-bold tracking-[-0.015em] outline-none"
      >
        {TITLES[flow.step]}
      </h2>
      {#if DESCRIPTIONS[flow.step]}
        <p class="text-muted-foreground mt-1 text-sm">{DESCRIPTIONS[flow.step]}</p>
      {/if}
    </div>

    {#if flow.step === 'choose'}
      <ChooseStep {flow} {cancelLabel} onCancel={cancel} />
    {:else if flow.step === 'processing'}
      <ProcessingStep {flow} />
    {:else if besidePage}
      <GuidedReview
        {flow}
        {tour}
        {cancelLabel}
        onSave={save}
        onStartOver={startOver}
        onCancel={cancel}
      />
    {:else}
      <ReviewStep {flow} {cancelLabel} onSave={save} onStartOver={startOver} onCancel={cancel} />
    {/if}
  </div>
{/snippet}

{#if page}
  <div class="page-beside">
    <div class="min-w-0 space-y-6">
      {@render intro?.()}
      {@render steps()}
    </div>
    <LivePage data={page} parts={pageParts} busy={flow.step === 'processing'} />
  </div>
{:else}
  {@render intro?.()}
  {@render steps()}
{/if}
