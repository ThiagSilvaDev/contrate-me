<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import { aiAccess } from '../features/welcome/ai-access.js';
  import CvImport from '../features/profile/import/CvImport.svelte';
  import HelloStep from '../features/welcome/HelloStep.svelte';
  import ProfileStep from '../features/welcome/ProfileStep.svelte';
  import ReadyStep from '../features/welcome/ReadyStep.svelte';
  import StartStep from '../features/welcome/StartStep.svelte';
  import { firstNameOf, nextStepAfterWelcome } from '../features/welcome/welcome-text.js';
  import { appState } from '../lib/app-state.svelte.js';
  import { filledBasics, hasNoItems } from '../lib/readiness.js';
  import { router, welcomePath, type WelcomeStep } from '../lib/router.svelte.js';
  import { session } from '../lib/session.svelte.js';

  let { step }: { step: WelcomeStep } = $props();

  /** Where each screen is, counting the three ways to start as the same step. */
  const STEP_NUMBER: Partial<Record<WelcomeStep, number>> = {
    hello: 1,
    start: 2,
    import: 3,
    paste: 3,
    profile: 3
  };
  const STEP_COUNT = 3;
  const PREVIOUS: Partial<Record<WelcomeStep, WelcomeStep>> = {
    start: 'hello',
    import: 'start',
    paste: 'start',
    profile: 'start',
    ready: 'start'
  };

  let heading = $state<HTMLElement>();
  let loadFailed = $state(false);
  let seenSent = false;

  const profile = $derived(appState.profile);
  // Ready until the settings load; the import itself says what is wrong when it fails.
  const ai = $derived(aiAccess());
  const hasName = $derived(Boolean(profile?.basics.fullName.trim()));
  const hasProfile = $derived(
    profile !== null && (filledBasics(profile).length > 0 || !hasNoItems(profile))
  );
  const profileLoaded = $derived(profile !== null);
  /** What the name step found when it opened, so saving there does not change its heading. */
  const found = $derived(
    step === 'profile' && profileLoaded ? untrack(() => ({ hasName, hasProfile })) : null
  );
  const firstName = $derived(firstNameOf(profile?.basics.fullName || (session.user?.name ?? '')));
  const next = $derived(profile && nextStepAfterWelcome(profile, ai));
  const stepNumber = $derived(STEP_NUMBER[step]);

  const text = $derived.by((): { title: string; description?: string } => {
    switch (step) {
      case 'hello':
        return {
          title: firstName
            ? `Olá, ${firstName}. Que bom ter você aqui.`
            : 'Olá, que bom ter você aqui.',
          description: 'O Vitfolio ajuda você a ter um currículo sob medida para cada vaga.'
        };
      case 'start':
        return {
          title: 'Como você quer começar?',
          description:
            ai === 'ready'
              ? 'Escolha o que for mais fácil agora. Depois dá para usar as outras opções também.'
              : undefined
        };
      case 'import':
      case 'paste':
        return { title: 'Use o que você já tem' };
      case 'profile':
        return {
          title: found?.hasName ? 'Confira o seu nome' : 'Vamos começar pelo seu nome',
          description: found?.hasProfile
            ? 'O resto do seu perfil continua como está.'
            : 'O resto do perfil você conta depois, aos poucos.'
        };
      case 'ready':
        return next
          ? { title: next.title, description: next.message }
          : { title: 'Seu Perfil mestre' };
    }
  });

  function open(target: WelcomeStep, replace = false) {
    void router.navigate(welcomePath(target), replace);
  }

  /** Goes back in the browser's history when it leads to the previous screen. */
  function goBack() {
    const previous = PREVIOUS[step];
    if (!previous) return;
    if (router.previousPath === welcomePath(previous)) window.history.back();
    else open(previous, true);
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

  <div
    class={[
      'mx-auto w-full space-y-6 px-4 pt-6 pb-10 sm:px-6 sm:pt-14',
      step === 'import' || step === 'paste' ? 'max-w-3xl' : 'max-w-xl'
    ]}
  >
    <div>
      {#if stepNumber}
        <p class="text-muted-foreground mb-3 flex items-center gap-3 text-xs font-medium">
          Passo {stepNumber} de {STEP_COUNT}
          <span class="flex gap-1" aria-hidden="true">
            {#each { length: STEP_COUNT }, index}
              <span
                class={[
                  'h-1 w-6 rounded-full',
                  index < stepNumber ? 'bg-muted-foreground' : 'bg-border'
                ]}
              ></span>
            {/each}
          </span>
        </p>
      {/if}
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

    {#if step === 'hello'}
      <HelloStep onNext={() => open('start')} />
    {:else if step === 'start'}
      <StartStep
        {ai}
        {hasProfile}
        onChoose={open}
        onChooseModel={() => void router.navigate('/settings/ai')}
        onBack={goBack}
      />
    {:else if step === 'import' || step === 'paste'}
      {#key step}
        <CvImport
          startMode={step === 'paste' ? 'paste' : 'file'}
          cancelLabel="Voltar"
          onCancel={goBack}
          onDone={() => open('ready', true)}
        />
      {/key}
    {:else if !profile || !next}
      {@render waitingForProfile()}
    {:else if step === 'profile'}
      <ProfileStep {profile} onSaved={() => open('ready', true)} onBack={goBack} />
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
</div>
