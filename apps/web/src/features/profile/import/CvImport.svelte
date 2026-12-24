<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { FullProfile } from '@vitfolio/shared';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { registerUnsavedGuard } from '$lib/unsaved-guard.svelte.js';
  import ChooseStep from './ChooseStep.svelte';
  import ProcessingStep from './ProcessingStep.svelte';
  import { readCvFile } from './read/read-cv-file.js';
  import { fieldId } from './review/review-sections.js';
  import ReviewStep from './review/ReviewStep.svelte';
  import { CvImport } from './state/cv-import.svelte.js';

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
  }

  let { onDone, onCancel, cancelLabel = 'Cancelar' }: Props = $props();

  let heading = $state<HTMLElement>();

  const flow = new CvImport(
    {
      readFile: readCvFile,
      draft: (text, signal) => api.draftProfileImport(text, signal),
      loadProfile: () => appState.loadProfile(),
      save: (input) => api.saveProfileImport(input)
    },
    {
      focusStep: () => void tick().then(() => heading?.focus()),
      focusField: (key) => void tick().then(() => document.getElementById(fieldId(key))?.focus())
    }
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

  const TITLES = {
    choose: 'Escolha o seu currículo',
    processing: 'Preparando o seu currículo',
    review: 'Confira o que encontramos'
  } as const;
  const DESCRIPTIONS = {
    choose: 'Pode ser o que você já usa hoje. Nós organizamos as informações para você.',
    processing: '',
    review: 'Corrija o que precisar e desmarque o que não quiser no perfil.'
  } as const;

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
  {:else}
    <ReviewStep {flow} {cancelLabel} onSave={save} onStartOver={startOver} onCancel={cancel} />
  {/if}
</div>
