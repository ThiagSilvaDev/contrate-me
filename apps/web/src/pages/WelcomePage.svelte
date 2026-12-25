<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { buildResumeDataFromProfile } from '@vitfolio/shared';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import { aiAccess } from '../features/welcome/ai-access.js';
  import CvImport from '../features/profile/import/CvImport.svelte';
  import LivePage from '../features/profile/live-page/LivePage.svelte';
  import NameForm from '../features/welcome/NameForm.svelte';
  import ReadyStep from '../features/welcome/ReadyStep.svelte';
  import StartStep from '../features/welcome/StartStep.svelte';
  import { firstNameOf, nextStepAfterWelcome } from '../features/welcome/welcome-text.js';
  import { appState } from '../lib/app-state.svelte.js';
  import { filledBasics, hasNoItems } from '../lib/readiness.js';
  import { router, welcomePath, type WelcomeStep } from '../lib/router.svelte.js';
  import { session } from '../lib/session.svelte.js';

  let { step }: { step: WelcomeStep } = $props();

  let heading = $state<HTMLElement>();
  let loadFailed = $state(false);
  let seenSent = false;
  /** What is typed in the name form; undefined until the form opens with what the profile has. */
  let name = $state<string>();
  let role = $state<string>();
  /** Chosen on the first screen, for the import to read at once. */
  let chosenFile = $state.raw<File>();

  const profile = $derived(appState.profile);
  // Ready until the settings load; the import itself says what is wrong when it fails.
  const ai = $derived(aiAccess());
  const hasProfile = $derived(
    profile !== null && (filledBasics(profile).length > 0 || !hasNoItems(profile))
  );
  const firstName = $derived(firstNameOf(profile?.basics.fullName || (session.user?.name ?? '')));
  const next = $derived(profile && nextStepAfterWelcome(profile, ai));
  /** The page beside the form follows what is being typed. */
  const typedPage = $derived.by(() => {
    if (!profile) return null;
    const page = buildResumeDataFromProfile(profile);
    page.basics.fullName = name?.trim() || page.basics.fullName;
    page.basics.headline = role?.trim() || page.basics.headline;
    return page;
  });

  const text = $derived.by((): { title: string; description?: string } => {
    switch (step) {
      case 'start':
        return {
          title: firstName
            ? `Olá, ${firstName}. Seu currículo começa aqui.`
            : 'Seu currículo começa aqui',
          description:
            'Conte sua experiência uma vez e veja a página se formar. Depois, a IA adapta o currículo a cada vaga, só com o que você contou.'
        };
      case 'import':
      case 'paste':
        return { title: 'Use o que você já tem' };
      case 'ready':
        return next
          ? { title: next.title, description: next.message }
          : { title: 'Seu Perfil mestre' };
    }
  });

  function open(target: WelcomeStep, replace = false) {
    void router.navigate(welcomePath(target), replace);
  }

  /** Goes back in the browser's history when it leads to the first screen. */
  function goBack() {
    if (router.previousPath === welcomePath()) window.history.back();
    else open('start', true);
  }

  function importFile(file: File) {
    chosenFile = file;
    open('import');
  }

  function finish() {
    // The form opens again with what the profile has now.
    name = undefined;
    role = undefined;
    open('ready', true);
  }

  /** Skipping or finishing counts as seen, whatever was filled in. */
  function rememberSeen() {
    if (seenSent || appState.settings?.welcomeSeenAt) return;
    seenSent = true;
    void appState.rememberOnboarding({ welcomeSeen: true });
  }

  async function skip() {
    if (await router.navigate('/', true)) rememberSeen();
  }

  async function loadProfile() {
    loadFailed = false;
    try {
      await appState.loadProfile();
    } catch {
      loadFailed = true;
    }
  }

  // A file is read once: coming back to the import later asks for one again.
  $effect(() => {
    if (step !== 'import') chosenFile = undefined;
  });

  // Each screen starts at its heading, also when the browser goes back or forward.
  $effect(() => {
    void step;
    heading?.focus({ preventScroll: true });
  });

  // The end shows what was saved, so an address opened by hand without anything goes back.
  $effect(() => {
    if (step !== 'ready' || !profile) return;
    if (hasProfile) untrack(rememberSeen);
    else untrack(() => open('start', true));
  });

  onMount(() => {
    if (!appState.profile) void loadProfile();
  });
</script>

{#snippet waitingForProfile()}
  {#if loadFailed}
    <ErrorAlert title="Não foi possível carregar o seu perfil." onRetry={loadProfile} />
  {:else}
    <div aria-busy="true">
      <p role="status" class="sr-only">Carregando o seu perfil…</p>
      <div class="panel space-y-4 p-5" aria-hidden="true">
        <Skeleton class="h-4 w-40" />
        <Skeleton class="h-10 w-full" />
        <Skeleton class="h-4 w-56 max-w-full" />
      </div>
    </div>
  {/if}
{/snippet}

{#snippet stepHeading()}
  <div>
    <h1
      bind:this={heading}
      tabindex="-1"
      class="font-display text-foreground text-2xl font-bold tracking-[-0.025em] text-balance outline-none sm:text-3xl"
    >
      {text.title}
    </h1>
    {#if text.description}
      <p class="text-muted-foreground mt-2 text-base leading-relaxed text-pretty">
        {text.description}
      </p>
    {/if}
  </div>
{/snippet}

<div class="flex min-h-full flex-col">
  <header class="flex h-14 shrink-0 items-center justify-between gap-3 px-4 sm:px-6">
    <p class="font-display flex items-center gap-2.5 text-[1.0625rem] font-bold tracking-[-0.03em]">
      <img src="/vitfolio-logo.png" alt="" class="size-7 rounded-md" />
      Vitfolio
    </p>
    {#if step !== 'ready'}
      <Button variant="ghost" class="text-muted-foreground -mr-2.5" onclick={skip}>
        Pular <span class="sr-only">as boas-vindas</span>
      </Button>
    {/if}
  </header>

  <div class="mx-auto w-full max-w-xl px-4 pt-4 pb-10 sm:px-6 sm:pt-10 lg:max-w-6xl">
    {#if (step === 'import' || step === 'paste') && typedPage}
      {#key step}
        <CvImport
          startMode={step === 'paste' ? 'paste' : 'file'}
          startFile={chosenFile}
          besidePage={typedPage}
          intro={stepHeading}
          cancelLabel="Voltar"
          onCancel={goBack}
          onDone={finish}
        />
      {/key}
    {:else}
      <div class="page-beside">
        <div class="min-w-0 space-y-6">
          {@render stepHeading()}
          {#if step === 'start'}
            <StartStep
              {ai}
              {hasProfile}
              onFile={importFile}
              onPaste={() => open('paste')}
              onChooseModel={() => void router.navigate('/settings/ai')}
            >
              {#if profile}
                <NameForm {profile} bind:name bind:role primary={ai !== 'ready'} onSaved={finish} />
              {:else}
                {@render waitingForProfile()}
              {/if}
            </StartStep>
          {:else if !profile || !next}
            {@render waitingForProfile()}
          {:else if hasProfile}
            <ReadyStep
              {profile}
              {next}
              canUseAi={ai === 'ready'}
              onOpen={(path) => void router.navigate(path)}
              onBack={goBack}
            />
          {/if}
        </div>
        {#if typedPage}
          <LivePage data={typedPage} />
        {/if}
      </div>
    {/if}
  </div>
</div>
