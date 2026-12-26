<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { ArrowDown, ArrowLeft, ExternalLink, FileText } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { ScrollArea } from '$lib/components/ui/scroll-area/index.js';
  import * as Sheet from '$lib/components/ui/sheet/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import ModelSelector from '$lib/components/composed/ModelSelector.svelte';
  import ApplicationStatusMenu from '../features/applications/ApplicationStatusMenu.svelte';
  import SourceSelect from '../features/applications/SourceSelect.svelte';
  import TrackingDialog from '../features/applications/tracking/TrackingDialog.svelte';
  import ExportCheckDialog from '../features/chat/dialogs/ExportCheckDialog.svelte';
  import ChatSidePanel from '../features/chat/panel/ChatSidePanel.svelte';
  import {
    ChatSession,
    EMPTY_PASSAGE,
    NONE_UNDONE
  } from '../features/chat/state/chat-session.svelte.js';
  import {
    documentsStale,
    isLongText,
    pipelineStep,
    redoTarget,
    suggestionApplied,
    TEXT_MODES,
    timeDivider
  } from '../features/chat/state/chat-model.js';
  import { chatOrigin } from '../features/chat/state/chat-origin.js';
  import { describeTurnAlert, setOnScreen } from '../features/chat/state/turn-alerts.js';
  import ChatActionBar from '../features/chat/thread/ChatActionBar.svelte';
  import ChatComposer from '../features/chat/thread/ChatComposer.svelte';
  import ChatMessageItem from '../features/chat/thread/ChatMessageItem.svelte';
  import ChatProgress from '../features/chat/thread/ChatProgress.svelte';
  import ProfileNeeded from '../features/chat/thread/ProfileNeeded.svelte';
  import { formatApplicationCostLine } from '../features/settings/general/usage-format.js';
  import { jobTextError, type ApplicationDetail } from '@vitfolio/shared';
  import { IsMobile } from '$lib/hooks/is-mobile.svelte.js';
  import { router } from '../lib/router.svelte.js';

  interface Props {
    applicationId: string | null;
  }

  let { applicationId }: Props = $props();

  /** Below `sm` the company and the status take their own row, under the job title. */
  const narrow = new IsMobile(640);

  let scrollViewport = $state<HTMLElement | null>(null);
  /** The reader scrolled up from the latest message. */
  let awayFromBottom = $state(false);
  /** New messages keep the end in view until the reader scrolls up. */
  let following = true;
  let composer = $state<ReturnType<typeof ChatComposer>>();
  let actionBar = $state<ReturnType<typeof ChatActionBar>>();

  async function scrollToBottom() {
    following = true;
    await tick();
    scrollViewport?.scrollTo({
      top: scrollViewport.scrollHeight,
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
  }

  const session = new ChatSession({
    routeId: () => applicationId,
    view: {
      scrollToBottom,
      followMessages: async () => {
        if (following) await scrollToBottom();
      },
      focusComposer: () => composer?.focus(),
      focusAction: (id) => actionBar?.focusAction(id)
    }
  });

  const origin = $derived(chatOrigin(router.previousRoute, router.previousPath));

  function goBack() {
    // Going back in the history finds the page where it was left.
    if (origin.path === router.previousPath) window.history.back();
    else void router.navigate(origin.path);
  }

  /** Without a profile the panel has nothing to show, and the page has one thing to do. */
  const hasPanel = $derived(!session.needsProfile);

  $effect(() => session.seePanelNews());
  $effect(() => session.persistDrafts());
  $effect(() => {
    document.title = session.title;
  });
  $effect(() => setOnScreen(session.loadedId));

  // Loads on mount and when the route moves to another application.
  $effect(() => {
    const id = applicationId;
    untrack(() => session.open(id));
  });

  $effect(() => {
    const viewport = scrollViewport;
    if (!viewport) return;
    let lastTop = viewport.scrollTop;
    const update = () => {
      awayFromBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight > 160;
      // The page itself only scrolls down, so going up is always the reader.
      if (!awayFromBottom) following = true;
      else if (viewport.scrollTop < lastTop) following = false;
      lastTop = viewport.scrollTop;
    };
    update();
    viewport.addEventListener('scroll', update, { passive: true });
    return () => viewport.removeEventListener('scroll', update);
  });

  onMount(() => session.connect());
</script>

{#snippet sidePanel(inSheet: boolean)}
  {#if session.profile}
    <ChatSidePanel
      application={session.application}
      profile={session.profile}
      checkpoints={session.checkpoints}
      changedItemIds={session.changedIds}
      selectedItem={session.selectedItem}
      revealItemIds={session.revealItemIds}
      onRevealed={(found) => session.changesRevealed(found)}
      tab={session.sideTab}
      running={session.busy}
      defaultSectionOrder={session.defaultSectionOrder}
      {inSheet}
      class={inSheet ? 'h-full' : undefined}
      onTabChange={(next) => {
        session.sideTab = next;
        session.revealItemIds = null;
      }}
      onSelectItem={(item) => (session.selectedItem = item)}
      blockedReason={session.blockedReason}
      passageDrafts={(session.selectedItem && session.passageDrafts[session.selectedItem.itemId]) ||
        EMPTY_PASSAGE}
      onPassageDraft={(item, intent, text) => session.draftPassage(item, intent, text)}
      onAsk={(item, intent, text) => void session.askAboutPassage(item, intent, text)}
      onCommand={(command) => void session.runCommand(command)}
      onEdit={(item) => session.startEditing(item)}
      onReanalyze={(jobText) => void session.reanalyze(jobText)}
      onRestore={(checkpoint) => void session.restoreFromHistory(checkpoint)}
      onItems={(input) => void session.changeItems(input)}
      onGenerate={() => {
        session.sheetOpen = false;
        void session.generate();
      }}
      onDownload={() => (session.downloaded = true)}
      onFocus={(requirementId, focus) => void session.setFocus(requirementId, focus)}
      prioritiesPending={session.prioritiesPending}
      onApplyPriorities={() => void session.applyPriorities()}
      onDeclare={(requirementId, answer) => void session.declareEvidence(requirementId, answer)}
      onSource={(source) => session.setSource(source)}
    />
  {/if}
{/snippet}

{#snippet statusMenu(application: ApplicationDetail)}
  <ApplicationStatusMenu
    quiet
    outdated={documentsStale(application)}
    item={application}
    onTrack={(status) => session.tracking.choose(application, status)}
    onSource={(source) => session.setSource(source)}
  />
{/snippet}

{#snippet jobSourceField()}
  <SourceSelect
    value={session.jobSource}
    onchange={(source) => {
      session.jobSource = source;
    }}
    class="border-0"
  />
{/snippet}

<div
  data-chat-layout={session.isDesktop && hasPanel ? 'split' : 'single'}
  class={[
    'h-dvh w-full',
    session.isDesktop && hasPanel ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,42%)]' : 'flex flex-col'
  ]}
>
  <section class="bg-card flex h-dvh min-h-0 min-w-0 flex-col" aria-label="Chat da candidatura">
    <header class="flex min-h-14 shrink-0 flex-wrap items-center gap-x-2 px-3 py-1.5 sm:px-4">
      <Button
        variant="ghost"
        size="icon-sm"
        class="text-muted-foreground shrink-0 rounded-lg"
        onclick={goBack}
        aria-label={origin.label}
        title={origin.label}
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
      </Button>
      {#if session.loading && applicationId}
        <Skeleton class="h-5 w-1/2 rounded-md" />
      {:else}
        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-baseline gap-2">
            <h1
              class="text-foreground min-w-0 text-[15px] font-semibold max-sm:line-clamp-2 max-sm:leading-5 sm:truncate"
              title={session.application?.jobTitle}
            >
              {session.application ? session.application.jobTitle : 'Nova candidatura'}
            </h1>
            {#if session.application}
              <p
                class="text-muted-foreground hidden min-w-0 shrink-[2] truncate text-[13px] sm:block"
              >
                {[session.application.companyName, session.application.jobAnalysis?.seniority]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            {/if}
          </div>
          {#if session.application && session.usage && session.usage.totals.calls > 0}
            <p
              class="text-muted-foreground hidden truncate text-xs tabular-nums sm:block"
              data-testid="application-usage-line"
            >
              {formatApplicationCostLine(
                session.usage.totals.estCostMicros,
                session.usage.totals.calls
              )}
            </p>
          {/if}
        </div>
        {#if session.application?.jobUrl}
          <Button
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground shrink-0 rounded-lg"
            href={session.application.jobUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Abrir a vaga original"
            title="Abrir a vaga original"
          >
            <ExternalLink class="size-4" aria-hidden="true" />
          </Button>
        {/if}
        {#if session.application && !narrow.current}
          <div class="flex h-8 shrink-0 items-center px-2">
            {@render statusMenu(session.application)}
          </div>
        {/if}
        {#if !session.isDesktop && session.profile && hasPanel}
          <Button
            variant="outline"
            size="sm"
            class="relative shrink-0"
            aria-label={session.panelNews ? 'Ver currículo, que mudou' : 'Ver currículo'}
            onclick={() => (session.sheetOpen = true)}
          >
            <FileText class="size-4" aria-hidden="true" /> Currículo
            {#if session.panelNews}
              <span
                class="bg-primary ring-card absolute -top-1 -right-1 size-2.5 rounded-full ring-2"
                aria-hidden="true"
              ></span>
            {/if}
          </Button>
        {/if}
        {#if session.application && narrow.current}
          <!-- Starts under the title: the back button's width and the gap. -->
          <div class="flex h-7 min-w-0 basis-full items-center gap-3 pl-12">
            {#if session.application.companyName}
              <p class="text-muted-foreground min-w-0 truncate text-[13px]">
                {session.application.companyName}
              </p>
            {/if}
            <div class="flex shrink-0 items-center">{@render statusMenu(session.application)}</div>
          </div>
        {/if}
      {/if}
    </header>

    {#if session.loadError}
      <div class="p-4 sm:p-6">
        <ErrorAlert
          title="Não foi possível carregar a candidatura."
          message={session.loadError}
          onRetry={() => void session.reload()}
        />
      </div>
    {:else}
      {#if session.isEmpty}
        <!-- Pushes the greeting towards the middle; gives way first on short screens. -->
        <div class="min-h-0 shrink-[99] basis-[22dvh]" aria-hidden="true"></div>
      {/if}
      <div class={['relative flex min-h-0 flex-col', session.isEmpty ? 'shrink' : 'flex-1']}>
        <ScrollArea class="min-h-0 flex-1" bind:viewportRef={scrollViewport}>
          <!-- `relative` keeps the sr-only labels inside the scroll area; without it they stretch the page. -->
          <div class="relative mx-auto max-w-3xl px-4 pt-4 pb-10 sm:px-6">
            {#if session.loading}
              <div class="space-y-4" role="status">
                <span class="sr-only">Carregando conversa</span>
                <Skeleton class="ml-auto h-10 w-2/3 rounded-2xl" />
                <Skeleton class="h-24 w-full rounded-xl" />
              </div>
            {:else if session.needsProfile}
              <ProfileNeeded
                readiness={session.readiness}
                hasJob={Boolean(session.drafts.job.trim())}
              />
            {:else if session.isEmpty}
              <div class="space-y-2 text-center">
                <h2
                  class="font-display text-foreground text-2xl font-semibold tracking-tight sm:text-3xl"
                >
                  {session.firstName
                    ? `Olá, ${session.firstName}. Qual é a vaga?`
                    : 'Qual é a vaga?'}
                </h2>
                <p class="text-muted-foreground mx-auto max-w-md text-[15px]">
                  Cole o texto da vaga. A IA compara com o seu Perfil mestre e escreve o rascunho do
                  currículo.
                </p>
              </div>
            {:else if session.application && !session.messages.length && !session.running}
              <p class="text-muted-foreground text-sm">
                Esta vaga foi salva, mas ainda não foi comparada com o seu Perfil mestre.
              </p>
            {/if}

            {#each session.messages as message, index (message.id)}
              {@const redo =
                message.id === session.lastMessageId
                  ? redoTarget(message, session.checkpoints)
                  : null}
              {@const time = timeDivider(session.messages[index - 1], message)}
              {#if time}
                <p class={['text-muted-foreground text-center text-xs', index > 0 && 'mt-8']}>
                  <time datetime={message.createdAt}>{time}</time>
                </p>
              {/if}
              <!-- Messages of the same reply sit closer together than a change of turn. -->
              <div
                class={index === 0
                  ? 'mt-4'
                  : message.role === 'assistant' &&
                      session.messages[index - 1]?.role === 'assistant'
                    ? 'mt-5'
                    : 'mt-8'}
              >
                <ChatMessageItem
                  {message}
                  application={session.application}
                  profile={session.profile}
                  busy={session.busy}
                  undone={session.undone.get(message.id) ?? NONE_UNDONE}
                  replyText={session.running && message.id === session.lastMessageId
                    ? null
                    : (session.replies.get(message.id) ?? null)}
                  isLast={message.id === session.lastMessageId}
                  questionsOpen={message.id === session.openQuestionsId}
                  answerDrafts={session.answerDrafts[message.id] ?? {}}
                  isLatestDocuments={message.id === session.latestDocumentsId}
                  onUndo={(changeIndexes) => void session.undo(message.id, changeIndexes)}
                  onRedo={redo ? () => void session.restore(redo) : undefined}
                  onRetry={() => session.retry()}
                  onAnswerDraft={(questionId, text) =>
                    session.draftAnswer(message.id, questionId, text)}
                  onSubmitAnswers={(answers) =>
                    void session.runTurn({ command: 'proceed', answers, ...session.model })}
                  onApplyEdit={({ instruction, references }) =>
                    void session.runTurn({
                      text: instruction,
                      intent: 'edit',
                      references,
                      ...session.model
                    })}
                  isApplied={(instruction) =>
                    suggestionApplied(session.messages, message.id, instruction)}
                  onOpenPanel={(tab) => session.openPanel(tab)}
                  onShowChanges={(itemIds) => session.showChanges(itemIds)}
                  onGenerate={() => void session.generate()}
                  onDownload={() => (session.downloaded = true)}
                  onProfileAdded={(updated, updatedProfile) =>
                    session.profileAdded(updated, updatedProfile)}
                />
              </div>
            {/each}

            {#if session.pendingText}
              <div class="flex justify-end">
                <div
                  class="bg-muted text-foreground max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-6 sm:max-w-[75%]"
                >
                  <p
                    class={[
                      'wrap-break-word whitespace-pre-wrap',
                      isLongText(session.pendingText) && 'line-clamp-6'
                    ]}
                  >
                    {session.pendingText}
                  </p>
                </div>
              </div>
            {/if}

            {#if session.localError}
              {@const alert = describeTurnAlert({
                message: session.localError.message,
                code: session.localError.code
              })}
              <div
                role="alert"
                class="border-border mt-8 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm"
                data-testid="chat-local-error"
              >
                <p class="text-foreground min-w-0 flex-1">{alert.message}</p>
                {#if alert.settingsLink}
                  <Button
                    size="sm"
                    variant="outline"
                    onclick={() => void router.navigate(alert.settingsLink!.href)}
                  >
                    {alert.settingsLink.label}
                  </Button>
                {:else if alert.retryable}
                  <Button size="sm" variant="outline" onclick={() => session.retry()}
                    >Tentar de novo</Button
                  >
                {/if}
              </div>
            {/if}

            {#if session.running && session.progress}
              <ChatProgress
                text={session.progress.text}
                step={pipelineStep(session.progress.stage, session.phase)}
                startedAt={session.progress.startedAt}
                expected={session.progress.expected}
              />
            {/if}
          </div>
        </ScrollArea>
        <p class="sr-only" aria-live="polite">{session.announcement}</p>
        {#if !session.isEmpty}
          <!-- Messages fade out under the message box instead of meeting a hard line. -->
          <div
            class="from-card pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-linear-to-t to-transparent"
            aria-hidden="true"
          ></div>
        {/if}
        {#if awayFromBottom && !session.loading}
          <Button
            variant="outline"
            size="icon"
            class="bg-card dark:bg-muted absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full shadow-md"
            aria-label="Ir para o fim"
            title="Ir para o fim"
            onclick={() => void scrollToBottom()}
          >
            <ArrowDown class="size-4" aria-hidden="true" />
          </Button>
        {/if}
      </div>

      {#if !session.needsProfile}
        <div class="shrink-0 px-3 pb-3 sm:px-6">
          <div class="mx-auto max-w-3xl">
            {#if session.textMode && !session.running}
              {#key session.textMode}
                {@const textMode = session.textMode}
                <ChatComposer
                  bind:this={composer}
                  bind:value={session.drafts[textMode]}
                  title={TEXT_MODES[textMode].title}
                  placeholder={TEXT_MODES[textMode].placeholder}
                  blockedReason={session.blockedReason}
                  check={textMode === 'job' ? jobTextError : undefined}
                  onSend={(text) => void session.send(textMode, text)}
                  onClose={textMode === 'job' ? undefined : () => void session.closeText()}
                  extra={textMode === 'job' ? jobSourceField : undefined}
                />
              {/key}
            {:else if !session.loading}
              <ChatActionBar
                bind:this={actionBar}
                actions={session.actions}
                note={session.note}
                running={session.running}
                blockedReason={session.blockedReason}
                onAction={(id) => void session.runAction(id)}
                onStop={() => session.stop()}
              />
            {/if}
            <div class="mt-1.5 flex flex-wrap items-center justify-between gap-x-3">
              <p
                class={[
                  'text-xs',
                  session.blockedReason ? 'text-foreground' : 'text-muted-foreground'
                ]}
                role={session.blockedReason ? 'status' : undefined}
              >
                {session.blockedReason ?? 'A IA pode errar. Confira o currículo antes de enviar.'}
                {#if session.blockedReason && !session.missingKeys.length}
                  <Button
                    variant="link"
                    class="h-auto px-1 py-0 text-xs"
                    onclick={() => void router.navigate('/profile')}
                  >
                    Completar perfil
                  </Button>
                {/if}
              </p>
              {#if session.application?.appliedInstructionSkills?.length}
                {@const skills = session.application.appliedInstructionSkills
                  .map(({ name }) => name)
                  .join(', ')}
                <p
                  class="text-muted-foreground max-w-60 min-w-0 truncate text-xs"
                  title={`Skills de escrita usadas neste currículo: ${skills}`}
                >
                  Skills: {skills}
                </p>
              {/if}
              <ModelSelector
                value={session.model}
                onchange={(next) => (session.model = next)}
                disabled={session.running}
                ariaLabel="Modelo e raciocínio da IA"
                prefix="IA: "
                class="text-muted-foreground hover:text-foreground -mr-2 ml-auto h-8 min-w-0 border-0 bg-transparent px-2 text-xs font-normal shadow-none dark:bg-transparent"
              />
            </div>
          </div>
        </div>
      {/if}
    {/if}
  </section>

  {#if session.isDesktop && hasPanel}
    <aside class="sticky top-0 h-dvh min-w-0 overflow-hidden" aria-label="Painel da candidatura">
      {#if session.loading}
        <div
          class="border-border bg-card flex h-dvh flex-col gap-4 border-l p-5"
          aria-hidden="true"
        >
          <Skeleton class="h-8 w-full rounded-md" />
          <Skeleton class="min-h-0 flex-1 rounded-lg" />
        </div>
      {:else}
        {@render sidePanel(false)}
      {/if}
    </aside>
  {/if}
</div>

{#if !session.isDesktop}
  <Sheet.Root
    bind:open={session.sheetOpen}
    onOpenChange={(open) => {
      // A jump the closed panel never made must not happen the next time it opens.
      if (!open) session.revealItemIds = null;
    }}
  >
    <Sheet.Content
      side="bottom"
      class="gap-0 overflow-hidden rounded-t-2xl p-0 data-[side=bottom]:h-[88dvh] data-[side=bottom]:max-h-[88dvh]"
      aria-label="Painel da candidatura"
    >
      <Sheet.Title class="sr-only">Currículo, vaga e histórico</Sheet.Title>
      <Sheet.Description class="sr-only">
        Prévia do currículo, análise da vaga e versões desta candidatura.
      </Sheet.Description>
      {@render sidePanel(true)}
    </Sheet.Content>
  </Sheet.Root>
{/if}

<Dialog.Root
  bind:open={
    () => Boolean(session.editing),
    (open) => {
      if (!open) void session.closeEditor();
    }
  }
>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>Editar texto</Dialog.Title>
      <Dialog.Description>
        {session.editing?.item.label}. A edição vira uma nova versão no histórico.
      </Dialog.Description>
    </Dialog.Header>
    {#if session.editing}
      <Textarea
        bind:value={session.editing.text}
        rows={5}
        autosize
        aria-label="Texto do currículo"
      />
    {/if}
    <Dialog.Footer>
      <Button variant="outline" onclick={() => void session.closeEditor()}>Cancelar</Button>
      <Button
        disabled={!session.editing?.text.trim() || session.busy}
        onclick={() => void session.saveEdit()}>Salvar</Button
      >
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<TrackingDialog tracking={session.tracking} onLostFocus={() => actionBar?.focusAction()} />

{#if session.application && session.profile}
  <ExportCheckDialog
    bind:open={session.exportCheckOpen}
    application={session.application}
    profile={session.profile}
    defaultSectionOrder={session.defaultSectionOrder}
    onConfirm={() => void session.confirmGenerate()}
    onShowJob={() => {
      session.exportCheckOpen = false;
      session.openPanel('job');
    }}
  />
{/if}
