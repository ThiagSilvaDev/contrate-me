<script lang="ts">
  import { onMount } from 'svelte';
  import {
    ArrowRight,
    Check,
    ChevronDown,
    Eye,
    MessageCircle,
    PencilLine,
    Send,
    Users
  } from '@lucide/svelte';
  import {
    MIN_JOB_TEXT_LENGTH,
    nextActions,
    searchResults,
    type ApplicationSource,
    type ApplicationSummary,
    type NextActionKind
  } from '@vitfolio/shared';
  import PageHeader from '../layout/PageHeader.svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import HelpTip from '$lib/components/composed/HelpTip.svelte';
  import {
    countText,
    METRIC_HELP,
    percentText
  } from '../features/analytics/metrics-presentation.js';
  import {
    followUpText,
    NEXT_ACTION_LABEL,
    waitingText
  } from '../features/applications/history/next-actions.js';
  import SourceSelect from '../features/applications/SourceSelect.svelte';
  import { setPendingChatStart } from '../features/chat/state/chat-launch.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { formatNumber } from '$lib/format.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { router } from '$lib/router.svelte.js';
  import { toast } from '$lib/toast.svelte.js';

  let loading = $state(true);
  let loadFailed = $state(false);
  let busyIds = $state<string[]>([]);
  let followUpOpen = $state(false);
  let quickStart = $state('');
  let quickStartSource = $state<ApplicationSource | null>(null);
  let quickStartError = $state('');
  let quickStartField = $state<HTMLTextAreaElement | null>(null);
  let queueExpanded = $state(false);
  let followUpMessage = $state('');
  let followUpPath = $state('');
  let followUpJobUrl = $state<string | null>(null);

  /** How many actions show before "Mostrar mais", so the rest of the page stays in sight. */
  const QUEUE_PREVIEW = 5;

  const queue = $derived(nextActions(appState.applications, new Date()));
  const visibleQueue = $derived(queueExpanded ? queue : queue.slice(0, QUEUE_PREVIEW));
  const hiddenCount = $derived(queue.length - visibleQueue.length);
  const results = $derived(searchResults(appState.applications, 30, new Date()));
  const summary = $derived([
    {
      label: 'Respostas',
      value: countText(results.replies),
      percent: percentText(results.replies),
      help: METRIC_HELP.replies
    },
    {
      label: 'Entrevistas',
      value: countText(results.interviews),
      percent: percentText(results.interviews),
      help: METRIC_HELP.interviews
    },
    {
      label: 'Aguardando',
      value: formatNumber(results.waiting),
      percent: null,
      help: METRIC_HELP.waiting
    }
  ]);
  const onboarding = $derived([
    {
      label: 'Preencha seu perfil',
      path: '/profile',
      done: appState.profileReadiness.isReadyForApplications
    },
    {
      label: 'Escolha um modelo de IA disponível',
      path: '/settings/ai',
      done: appState.apiKeyConfigured === true
    },
    { label: 'Crie a primeira candidatura', path: '/applications/new', done: false }
  ]);
  const onboardingDone = $derived(onboarding.filter(({ done }) => done).length);
  const nextStep = $derived(onboarding.findIndex(({ done }) => !done));
  const isNewcomer = $derived(!loading && !loadFailed && appState.applications.length === 0);

  async function load() {
    loading = true;
    loadFailed = false;
    try {
      await appState.loadApplications();
    } catch {
      loadFailed = true;
    } finally {
      loading = false;
    }
  }

  const applicationPath = (item: ApplicationSummary) =>
    `/applications/${encodeURIComponent(item.id)}`;

  function startChat(event: SubmitEvent) {
    event.preventDefault();
    const length = quickStart.trim().length;
    if (length < MIN_JOB_TEXT_LENGTH) {
      quickStartError = length
        ? `Cole pelo menos ${MIN_JOB_TEXT_LENGTH} caracteres da descrição da vaga.`
        : 'Cole o texto da vaga para começar.';
      quickStartField?.focus();
      return;
    }
    setPendingChatStart(quickStart, quickStartSource);
    void router.navigate('/applications/new');
  }

  async function runAction(item: ApplicationSummary, action: NextActionKind) {
    const path = applicationPath(item);
    // The chat writes the draft, so the change card and its undo exist from the first version.
    if (action === 'review' || action === 'generate') {
      await router.navigate(path);
      return;
    }
    if (action === 'follow-up' || action === 'interview-follow-up') {
      followUpMessage = followUpText(action, item.jobTitle);
      followUpPath = path;
      followUpJobUrl = item.jobUrl && /^https?:\/\//i.test(item.jobUrl) ? item.jobUrl : null;
      followUpOpen = true;
      return;
    }
    if (busyIds.includes(item.id)) return;
    busyIds = [...busyIds, item.id];
    try {
      await appState.updateApplicationTracking(item.id, 'submitted');
      toast.success('Candidatura marcada como enviada.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível concluir a ação.');
    } finally {
      busyIds = busyIds.filter((id) => id !== item.id);
    }
  }

  async function copyFollowUp() {
    try {
      await navigator.clipboard.writeText(followUpMessage);
      toast.success('Mensagem copiada.');
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto para copiar manualmente.');
    }
  }

  const ACTION_ICON: Record<NextActionKind, typeof Eye> = {
    'interview-follow-up': Users,
    review: Eye,
    generate: PencilLine,
    submit: Send,
    'follow-up': MessageCircle
  };

  onMount(() => {
    void load();
  });
</script>

{#snippet firstSteps()}
  <section aria-labelledby="first-steps" class="panel p-5">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="first-steps" class="section-title">Primeiros passos</h2>
      <p class="text-muted-foreground text-xs tabular-nums">
        {onboardingDone} de {onboarding.length} concluídos
      </p>
    </div>
    <ol class="divide-border mt-3 divide-y">
      {#each onboarding as step, index (step.path)}
        {@const current = index === nextStep}
        <li class="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 last:pb-0">
          <span
            class={[
              'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums',
              step.done
                ? 'bg-success/12 text-success'
                : current
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground'
            ]}
            aria-hidden="true"
          >
            {#if step.done}<Check class="size-4" />{:else}{index + 1}{/if}
          </span>
          <div class="min-w-0 flex-1 basis-40">
            <p
              class={[
                'text-sm',
                current ? 'text-foreground font-semibold' : 'text-muted-foreground font-medium'
              ]}
            >
              {step.label}
              {#if step.done}<span class="sr-only">(concluído)</span>{/if}
            </p>
            {#if index === 0 && !step.done && appState.profileReadiness.missingLabels.length}
              <p class="text-muted-foreground mt-0.5 text-xs">
                Falta: {appState.profileReadiness.missingLabels.join(', ')}
              </p>
            {/if}
          </div>
          {#if !step.done}
            <Button
              variant={current ? 'default' : 'ghost'}
              size="sm"
              aria-label={`${current ? 'Começar' : 'Abrir'}: ${step.label}`}
              onclick={() => router.navigate(step.path)}
            >
              {current ? 'Começar' : 'Abrir'}
              <ArrowRight aria-hidden="true" />
            </Button>
          {/if}
        </li>
      {/each}
    </ol>
  </section>
{/snippet}

<div class="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
  <PageHeader
    title="Início"
    description={isNewcomer
      ? 'Conte sua experiência uma vez e adapte o currículo a cada vaga.'
      : 'Veja o que precisa de você agora ou cole uma vaga para adaptar seu currículo.'}
  />

  <!-- What to do now comes first: the queue, or the first steps before there is one. The AI has
       nothing to work with until the profile exists. -->
  {#if isNewcomer}
    {@render firstSteps()}
  {:else if loading && !appState.applications.length}
    <div aria-busy="true">
      <p role="status" class="sr-only">Carregando candidaturas…</p>
      <div class="panel divide-border divide-y" aria-hidden="true">
        <div class="px-5 py-4"><Skeleton class="h-5 w-32" /></div>
        {#each [1, 2, 3] as row (row)}
          <div class="flex items-center gap-3 px-5 py-3.5">
            <Skeleton class="size-9 rounded-lg" />
            <div class="flex-1 space-y-2">
              <Skeleton class="h-4 w-1/2 max-w-64" />
              <Skeleton class="h-3 w-1/3 max-w-40" />
            </div>
            <Skeleton class="hidden h-7 w-32 sm:block" />
          </div>
        {/each}
      </div>
    </div>
  {:else if loadFailed}
    <ErrorAlert title="Não foi possível carregar as candidaturas." onRetry={load} />
  {:else if appState.applications.length}
    <section aria-labelledby="next-actions" class="panel overflow-hidden">
      <div class="flex items-center gap-2 px-5 py-4">
        <h2 id="next-actions" class="section-title">Próximas ações</h2>
        {#if queue.length}
          <span class="text-muted-foreground text-sm font-medium tabular-nums">
            {queue.length}<span class="sr-only">{queue.length === 1 ? ' ação' : ' ações'}</span>
          </span>
        {/if}
        <HelpTip label="Próximas ações" text={METRIC_HELP.nextActions} />
      </div>
      {#if queue.length}
        <ul class="divide-border border-border divide-y border-t">
          {#each visibleQueue as action (action.item.id)}
            {@const { kind, item } = action}
            {@const Icon = ACTION_ICON[kind]}
            <li class="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:gap-4">
              <div class="flex min-w-0 flex-1 items-center gap-3">
                <span
                  class="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg"
                  aria-hidden="true"
                >
                  <Icon class="size-4" />
                </span>
                <div class="min-w-0 flex-1">
                  <a
                    href={applicationPath(item)}
                    class="text-foreground hover:text-primary line-clamp-2 text-sm font-semibold wrap-break-word underline-offset-2 hover:underline"
                    onclick={(event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      void router.navigate(applicationPath(item));
                    }}
                  >
                    {item.jobTitle}
                  </a>
                  <p class="text-muted-foreground mt-0.5 text-xs wrap-break-word">
                    {#if item.companyName}{item.companyName} ·
                    {/if}
                    {waitingText(action)}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                class="sm:min-w-40"
                disabled={busyIds.includes(item.id)}
                onclick={() => runAction(item, kind)}
              >
                {busyIds.includes(item.id) ? 'Processando…' : NEXT_ACTION_LABEL[kind]}
                <span class="sr-only">: {item.jobTitle}</span>
              </Button>
            </li>
          {/each}
        </ul>
        {#if hiddenCount > 0}
          <div class="border-border border-t p-2 text-center">
            <Button variant="ghost" size="sm" onclick={() => (queueExpanded = true)}>
              Mostrar mais {hiddenCount}
              <ChevronDown aria-hidden="true" />
            </Button>
          </div>
        {/if}
      {:else}
        <p class="text-muted-foreground border-border border-t px-5 py-4 text-sm">
          Tudo em dia. Quando uma candidatura precisar de você, ela aparece aqui.
        </p>
      {/if}
    </section>
  {/if}

  <form class="panel space-y-3 p-5" aria-label="Nova candidatura" novalidate onsubmit={startChat}>
    <label for="quick-start" class="section-title block">Nova candidatura</label>
    <Textarea
      id="quick-start"
      bind:ref={quickStartField}
      bind:value={quickStart}
      rows={3}
      autosize
      placeholder="Cole o texto da vaga"
      class="bg-card max-h-60 text-base md:text-sm"
      aria-invalid={quickStartError ? true : undefined}
      aria-describedby={quickStartError ? 'quick-start-error' : 'quick-start-hint'}
      oninput={() => (quickStartError = '')}
    />
    <div class="flex flex-wrap items-center justify-between gap-3">
      {#if quickStartError}
        <p id="quick-start-error" role="alert" class="text-danger min-w-0 flex-1 text-sm">
          {quickStartError}
        </p>
      {:else}
        <p id="quick-start-hint" class="text-muted-foreground min-w-0 flex-1 basis-56 text-xs">
          A IA compara a vaga com o seu Perfil mestre e prepara um rascunho para você revisar.
        </p>
      {/if}
      <div class="flex flex-wrap items-center gap-2">
        <SourceSelect
          value={quickStartSource}
          onchange={(source) => {
            quickStartSource = source;
          }}
        />
        <Button type="submit" variant={isNewcomer ? 'outline' : 'default'} size="lg" class="px-4">
          Começar conversa
        </Button>
      </div>
    </div>
  </form>

  {#if appState.applications.length && !loadFailed}
    <section aria-labelledby="recent-results" class="panel p-5">
      <div class="flex flex-wrap items-center justify-between gap-2 pb-4">
        <h2 id="recent-results" class="section-title">Últimos 30 dias</h2>
        <Button
          variant="link"
          size="sm"
          class="-mr-2.5 font-semibold"
          onclick={() => router.navigate('/analytics')}
        >
          Ver desempenho
          <ArrowRight class="size-4" aria-hidden="true" />
        </Button>
      </div>
      {#if results.sent}
        <!-- One row each on a phone: three columns have no room for the 40px help buttons. -->
        <dl class="divide-border grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {#each summary as metric (metric.label)}
            <div
              class="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0 sm:flex-col sm:items-stretch sm:px-5 sm:py-0 sm:first:pl-0 sm:last:pr-0"
            >
              <dt class="text-muted-foreground flex items-center gap-0.5 text-xs font-medium">
                {metric.label}
                <HelpTip label={metric.label} text={metric.help} />
              </dt>
              <dd class="shrink-0 sm:mt-1">
                <span
                  class="font-display text-foreground text-xl font-bold tracking-tight sm:text-2xl"
                >
                  {metric.value}
                </span>
                {#if metric.percent}
                  <span class="text-muted-foreground text-xs tabular-nums">{metric.percent}</span>
                {/if}
              </dd>
            </div>
          {/each}
        </dl>
      {:else}
        <p class="text-muted-foreground text-sm">
          Nenhum envio registrado neste período. Ao marcar uma candidatura como enviada, as
          respostas aparecem aqui.
        </p>
      {/if}
    </section>
  {/if}

  {#if !isNewcomer && appState.profileLoaded && appState.profileReadiness.percent < 100}
    <section
      aria-labelledby="complete-profile"
      class="panel flex flex-wrap items-center justify-between gap-3 px-5 py-4"
    >
      <div class="min-w-0 flex-1 basis-56">
        <h2 id="complete-profile" class="section-title">Complete seu perfil</h2>
        <p class="text-muted-foreground mt-0.5 text-sm">
          O que falta: {appState.profileReadiness.missingLabels.join(', ')}
        </p>
      </div>
      <Button variant="outline" size="sm" onclick={() => router.navigate('/profile')}>
        Editar perfil
      </Button>
    </section>
  {/if}
</div>

<Dialog.Root bind:open={followUpOpen}>
  <Dialog.Content>
    <Dialog.Header>
      <Dialog.Title>Fazer follow-up</Dialog.Title>
      <Dialog.Description
        >Edite a mensagem e copie para o canal em que você fez a candidatura.</Dialog.Description
      >
    </Dialog.Header>
    <Textarea rows={6} bind:value={followUpMessage} aria-label="Mensagem de follow-up" />
    <Dialog.Footer>
      {#if followUpJobUrl}
        <Button variant="outline" href={followUpJobUrl} target="_blank" rel="noopener noreferrer"
          >Abrir vaga</Button
        >
      {:else}
        <Button variant="outline" onclick={() => router.navigate(followUpPath)}
          >Abrir candidatura</Button
        >
      {/if}
      <Button onclick={copyFollowUp}>Copiar mensagem</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
