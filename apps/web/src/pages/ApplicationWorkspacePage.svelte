<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    buildResumeDataFromPlan,
    buildResumeDataFromProfile,
    DEFAULT_MODEL_CHOICE,
    DEFAULT_RESUME_SECTION_ORDER,
    estimateResumePages,
    fitMatchScore
  } from '@contrate-me/shared';
  import type {
    ApplicationDetail,
    ApplicationTrackingStatus,
    DensityPreset,
    GenerateProgressEvent,
    ModelChoice,
    TailoredResumeData,
    TailoringPlan
  } from '@contrate-me/shared';
  import { FileText } from '@lucide/svelte';
  import * as Sheet from '$lib/components/ui/sheet/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import FitDiagnosisStep from '../features/applications/fit/FitDiagnosisStep.svelte';
  import { resolveFit } from '../features/applications/fit/fit-evidence.js';
  import PreflightBanner from '../features/applications/job/PreflightBanner.svelte';
  import InteractiveReviewStep from '../features/applications/InteractiveReviewStep.svelte';
  import JobInputStep from '../features/applications/JobInputStep.svelte';
  import OutputWorkspaceStep from '../features/applications/OutputWorkspaceStep.svelte';
  import ResumePreviewPanel, {
    type ResumePreviewMode
  } from '../features/applications/preview/ResumePreviewPanel.svelte';
  import {
    buildPreviewHighlights,
    type PreviewChange
  } from '../features/applications/preview/preview-highlights.js';
  import {
    readPreviewHidden,
    writePreviewHidden
  } from '../features/applications/preview/preview-storage.js';
  import { countReviewChanges } from '../features/applications/review/review-metrics.js';
  import JobDetailsSheet from '../features/applications/workspace/JobDetailsSheet.svelte';
  import WorkspaceHeader, {
    type PreviewAction
  } from '../features/applications/workspace/WorkspaceHeader.svelte';
  import WorkspaceStepper from '../features/applications/workspace/WorkspaceStepper.svelte';
  import {
    initialStep,
    workspaceSteps,
    type WorkspaceStep
  } from '../features/applications/workspace/workspace-steps.js';
  import { workspaceState } from '../features/applications/workspace-state.js';
  import { api } from '../lib/api/index.js';
  import { appState } from '../lib/app-state.svelte.js';
  import ErrorAlert from '../components/ui/ErrorAlert.svelte';
  import { buildPdfPreviewUrl } from '../lib/pdf-preview.js';
  import { evaluateProfileReadiness } from '../lib/readiness.js';
  import { router } from '../lib/router.svelte.js';
  import { toast } from '../lib/toast.svelte.js';
  import { registerUnsavedGuard } from '../lib/unsaved-guard.svelte.js';

  const DESKTOP_MEDIA_QUERY = '(min-width: 1280px)';

  function matchesDesktop(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  }

  interface Props {
    applicationId: string | null;
  }

  let { applicationId }: Props = $props();

  let step = $state<WorkspaceStep>('job');
  let jobDetailsOpen = $state(false);
  let application = $state<ApplicationDetail | null>(null);
  let profile = $derived(appState.profile);
  let selectedModel = $state<ModelChoice>(DEFAULT_MODEL_CHOICE);
  let loading = $state(true);
  let loadError = $state('');
  let reviewDirty = $state(false);
  let outputOpened = $state(false);
  let reviewBusy = $state(false);
  let jobBusy = $state(false);
  let diagnosisBusy = $state(false);
  let generating = $state(false);
  let progressEvents = $state<GenerateProgressEvent[]>([]);

  // Live preview state: desktop split-panel preference and narrow-screen Sheet.
  let isDesktop = $state(matchesDesktop());
  let previewHidden = $state(readPreviewHidden());
  let previewSheetOpen = $state(false);
  let reviewDraftPlan = $state<TailoringPlan | null>(null);
  let previewDensityOverride = $state<DensityPreset | null>(null);
  let reviewStep = $state<ReturnType<typeof InteractiveReviewStep>>();

  const profileReadiness = $derived(evaluateProfileReadiness(profile));

  async function init() {
    loading = true;
    loadError = '';
    try {
      const [, settings] = await Promise.all([appState.loadProfile(), appState.loadSettings()]);
      selectedModel = { model: settings.defaultModel, reasoning: settings.defaultReasoning };

      if (applicationId) {
        const appData = await api.getApplication(applicationId);
        application = appData;
        selectedModel = { model: appData.modelUsed, reasoning: appData.reasoningUsed };
        goToStep(initialStep(appData));
      }
    } catch (err) {
      loadError = err instanceof Error ? err.message : 'Erro ao carregar candidatura';
    } finally {
      loading = false;
    }
  }

  function goToStep(next: WorkspaceStep) {
    if (next === 'output') outputOpened = true;
    previewSheetOpen = false;
    if (next !== step) document.querySelector('main')?.scrollTo({ top: 0, behavior: 'instant' });
    step = next;
  }

  function updateApplication(updated: ApplicationDetail) {
    const summaryChanged =
      application?.status !== updated.status || application?.matchScore !== updated.matchScore;
    application = updated;
    previewDensityOverride = null;
    if (!updated.tailoringPlan) reviewDraftPlan = null;
    if (summaryChanged) void appState.loadApplications(true).catch(() => {});
  }

  async function trackApplication(status: ApplicationTrackingStatus) {
    const target = application;
    if (!target) return;
    try {
      const tracking = await api.updateApplicationTracking(target.id, status);
      if (application?.id === target.id) application = { ...application, tracking };
      appState.setApplicationTracking(target.id, tracking);
      toast.success('Acompanhamento atualizado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao atualizar acompanhamento');
    }
  }

  async function runGeneration(targetApp: ApplicationDetail, densityPreset?: DensityPreset) {
    if (generating) return;
    generating = true;
    try {
      goToStep('output');
      progressEvents = [];
      const finalApp = await api.generateStream(targetApp.id, { densityPreset }, (evt) => {
        progressEvents = [...progressEvents, evt];
        if (evt.stage === 'error') toast.error(evt.message);
      });
      if (finalApp) {
        application = finalApp;
        previewDensityOverride = null;
        if (finalApp.status === 'generated') {
          toast.success(
            finalApp.pdfExportError ? 'Documento Word gerado.' : 'Currículo gerado com sucesso!'
          );
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro durante a geração do currículo');
    } finally {
      generating = false;
      void appState.loadApplications(true).catch(() => {});
    }
  }

  function setPreviewHidden(next: boolean) {
    previewHidden = next;
    writePreviewHidden(next);
  }

  async function handlePreviewHighlightClick(change: PreviewChange) {
    if (previewSheetOpen) {
      previewSheetOpen = false;
      await tick();
    }
    if (step !== 'review') return;
    await reviewStep?.jumpTo(change.targetId, change.tab);
  }

  const changingApplication = $derived(generating || reviewBusy || jobBusy || diagnosisBusy);
  const blockedReason = $derived(
    appState.apiKeyConfigured === false
      ? 'Configure a chave da DeepSeek API para usar a IA.'
      : !profileReadiness.isReadyForApplications
        ? 'Complete seu Perfil Mestre para usar a IA.'
        : null
  );
  const workspace = $derived(
    workspaceState(application, {
      reviewDirty,
      outputOpened,
      busy: changingApplication
    })
  );

  const defaultSectionOrder = $derived(
    appState.settings?.defaultSectionOrder ?? DEFAULT_RESUME_SECTION_ORDER
  );
  const livePlan = $derived(reviewDraftPlan ?? application?.tailoringPlan ?? null);
  const previewSectionOrder = $derived(
    livePlan?.sectionOrder?.length ? livePlan.sectionOrder : defaultSectionOrder
  );
  const previewDensity = $derived<DensityPreset>(
    previewDensityOverride ?? application?.densityPreset ?? 'normal'
  );
  const pdfPreviewUrl = $derived(
    application?.hasPdf && !application.pdfExportError
      ? buildPdfPreviewUrl(
          api.getPdfDownloadUrl(application.id, { inline: true, version: application.updatedAt })
        )
      : null
  );

  const previewMode = $derived.by<ResumePreviewMode>(() => {
    if (step === 'job' || step === 'diagnosis') return 'profile';
    if (step === 'review') return livePlan ? 'review' : 'profile';
    return pdfPreviewUrl && !generating ? 'pdf' : 'html-fallback';
  });

  const pdfFallbackReason = $derived.by(() => {
    if (previewMode !== 'html-fallback') return null;
    if (generating) {
      return 'Gerando os novos arquivos… Exibindo prévia aproximada em HTML enquanto isso.';
    }
    if (application?.pdfExportError) {
      return 'Não foi possível gerar o PDF desta versão. Exibindo prévia aproximada em HTML.';
    }
    return 'Nenhum PDF gerado ainda. Exibindo prévia aproximada em HTML.';
  });

  const previewData = $derived.by<TailoredResumeData | null>(() => {
    if (!profile) return null;
    if (step === 'job' || step === 'diagnosis') return buildResumeDataFromProfile(profile);
    return livePlan
      ? buildResumeDataFromPlan(profile, livePlan)
      : buildResumeDataFromProfile(profile);
  });

  const previewHighlights = $derived(
    step === 'review' && profile && livePlan ? buildPreviewHighlights(profile, livePlan) : undefined
  );

  const previewPageBadge = $derived.by(() => {
    if (previewMode === 'pdf' && application?.pageCount) {
      return `${application.pageCount} ${application.pageCount === 1 ? 'página' : 'páginas'}`;
    }
    if (!previewData) return null;
    const pages = estimateResumePages(previewData, previewDensity);
    return pages > 0 ? `~${pages} ${pages === 1 ? 'página' : 'páginas'}` : null;
  });

  // The preview only changes in Revisão and Word & PDF; earlier steps show the untouched
  // Master Profile. On desktop the column is always there: a slim rail on Vaga and
  // Diagnóstico (or when hidden) that slides open on the docked steps, so the résumé never
  // pops in from nowhere.
  const previewDockable = $derived(step === 'review' || step === 'output');
  const desktopColumn = $derived(isDesktop && !loadError);
  const previewExpanded = $derived(
    desktopColumn &&
      // While a saved application loads, hold the column open: most reopen on a docked step.
      ((loading && Boolean(applicationId)) ||
        (previewDockable && !previewHidden && Boolean(previewData)))
  );
  const showPreviewSheet = $derived(!isDesktop || !previewDockable);
  // Phones have no rail: the preview link lives in the header's links line instead.
  const previewAction = $derived.by<PreviewAction | null>(() => {
    if (isDesktop || loading || loadError || !profile || !previewData) return null;
    return {
      label: 'Ver currículo',
      detail: previewPageBadge,
      onClick: () => (previewSheetOpen = true)
    };
  });

  function openPreviewFromRail() {
    if (previewDockable) setPreviewHidden(false);
    else previewSheetOpen = true;
  }

  const fit = $derived(resolveFit(application));
  const steps = $derived(
    workspaceSteps({
      hasJobAnalysis: Boolean(application?.jobAnalysis),
      requirementCount:
        (application?.jobAnalysis?.mustHaveRequirements.length ?? 0) +
        (application?.jobAnalysis?.niceToHaveRequirements.length ?? 0),
      hasDiagnosis: Boolean(fit),
      matchScore: fit ? fitMatchScore(fit) : null,
      weakRequirementCount:
        fit?.requirements.filter(
          ({ status, focus }) => status !== 'supported' && focus !== 'ignore'
        ).length ?? 0,
      hasPlan: workspace.canOpenReview,
      reviewDirty,
      reviewCurrent: workspace.reviewCurrent,
      reviewChangeCount: application?.tailoringPlan
        ? countReviewChanges(application.tailoringPlan)
        : 0,
      hasOutput: Boolean(application?.hasDocx || application?.hasPdf),
      outputCurrent: workspace.outputCurrent,
      canOpenOutput: workspace.canOpenOutput,
      generating
    })
  );

  onMount(() => {
    void init();
    const unregisterGuard = registerUnsavedGuard({
      isDirty: () => reviewDirty,
      confirm: () => ({
        title: 'Alterações não salvas',
        message: 'Salve o rascunho da revisão para manter suas edições.',
        confirmLabel: 'Sair sem salvar',
        variant: 'warning'
      })
    });

    let cleanupMedia = () => {};
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
      isDesktop = mq.matches;
      const onMediaChange = (event: MediaQueryListEvent) => {
        isDesktop = event.matches;
        if (event.matches && previewDockable) previewSheetOpen = false;
      };
      mq.addEventListener('change', onMediaChange);
      cleanupMedia = () => mq.removeEventListener('change', onMediaChange);
    }

    return () => {
      unregisterGuard();
      cleanupMedia();
    };
  });
</script>

<div
  data-workspace-layout={!desktopColumn ? 'single' : previewExpanded ? 'split' : 'rail'}
  class={[
    desktopColumn
      ? [
          // Both column templates share one shape so the browser can interpolate them.
          '@container/workspace grid w-full items-start transition-[grid-template-columns] duration-300 ease-out motion-reduce:transition-none',
          previewExpanded
            ? 'grid-cols-[minmax(0,1fr)_minmax(0,45%)]'
            : 'grid-cols-[minmax(0,1fr)_minmax(0,2.75rem)]'
        ]
      : 'mx-auto max-w-6xl px-4 py-4 sm:px-6 lg:px-8 lg:py-5'
  ]}
>
  <div
    data-workspace-content-column
    class={['@container min-w-0 space-y-4', desktopColumn && 'px-5 py-4 lg:py-5 xl:px-6 2xl:px-8']}
  >
    <WorkspaceHeader
      {application}
      loading={loading && Boolean(applicationId)}
      onBack={() => router.navigate('/applications')}
      onTrack={trackApplication}
      onOpenJobDetails={() => (jobDetailsOpen = true)}
      {previewAction}
    />

    {#if loading}
      <div class="space-y-4" aria-busy="true" aria-label="Carregando candidatura">
        <div class="grid grid-cols-4 gap-2">
          {#each { length: 4 } as _, index (index)}
            <Skeleton class="h-11 rounded-lg" />
          {/each}
        </div>
        <Skeleton class="h-72 rounded-2xl" />
      </div>
    {:else if loadError}
      <ErrorAlert
        title="Não foi possível carregar a candidatura."
        message={loadError}
        onRetry={init}
      />
    {:else}
      <WorkspaceStepper
        {steps}
        currentStep={step}
        disabled={workspace.busy}
        onSelectStep={goToStep}
      />

      <PreflightBanner
        profileReady={profileReadiness.isReadyForApplications}
        apiKeyConfigured={appState.apiKeyConfigured}
        onGoToProfile={() => router.navigate('/profile')}
        onGoToSettings={() => router.navigate('/settings')}
      />
    {/if}

    {#if !loading && !loadError && profile && previewData}
      {#if step === 'job'}
        <JobInputStep
          {application}
          {selectedModel}
          {profileReadiness}
          showPreflight={false}
          apiKeyConfigured={appState.apiKeyConfigured}
          bind:busy={jobBusy}
          onModelChange={(m) => (selectedModel = m)}
          onAnalyzed={(created) => {
            updateApplication(created);
            goToStep('diagnosis');
            router.navigate(`/applications/${created.id}`, true);
          }}
          onGoToDiagnosis={() => goToStep('diagnosis')}
        />
      {/if}
      {#if step === 'diagnosis' && application?.jobAnalysis}
        <FitDiagnosisStep
          {application}
          {profile}
          {selectedModel}
          {reviewDirty}
          {blockedReason}
          bind:busy={diagnosisBusy}
          onModelChange={(m) => (selectedModel = m)}
          onUpdated={updateApplication}
          onProposeReady={(updated) => {
            updateApplication(updated);
            goToStep('review');
          }}
          onGoToReview={() => goToStep('review')}
        />
      {/if}
      {#if application?.tailoringPlan}
        <div hidden={step !== 'review'}>
          <InteractiveReviewStep
            bind:this={reviewStep}
            {application}
            {profile}
            {selectedModel}
            active={step === 'review'}
            onModelChange={(m) => (selectedModel = m)}
            onDraftPlanChange={(draft) => (reviewDraftPlan = draft)}
            bind:dirty={reviewDirty}
            bind:busy={reviewBusy}
            onUpdated={updateApplication}
            onApproveAndGenerate={(savedApp) => runGeneration(savedApp)}
            onOpenDiagnosis={() => goToStep('diagnosis')}
          />
        </div>
      {/if}
      {#if outputOpened && application}
        <div hidden={step !== 'output'}>
          <OutputWorkspaceStep
            {application}
            {generating}
            {progressEvents}
            warning={workspace.warning}
            canRegenerate={workspace.canRegenerate}
            {defaultSectionOrder}
            onPlanSaved={updateApplication}
            onDensityChange={(next) => (previewDensityOverride = next)}
            onEdit={() => goToStep('review')}
            onRegenerate={(density) => {
              if (workspace.canRegenerate && application) void runGeneration(application, density);
            }}
          />
        </div>
      {/if}
    {/if}
  </div>

  {#if desktopColumn}
    <aside
      class="sticky top-0 h-dvh min-w-0 overflow-hidden"
      data-workspace-preview-column
      data-state={previewExpanded ? 'expanded' : 'rail'}
    >
      {#if !previewExpanded}
        <button
          type="button"
          data-workspace-preview-rail
          disabled={!previewData}
          onclick={openPreviewFromRail}
          aria-label={previewDockable ? 'Mostrar prévia do currículo' : 'Ver currículo'}
          title={previewDockable ? 'Mostrar prévia do currículo' : 'Ver currículo'}
          class="border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 flex h-full w-full flex-col items-center gap-3 border-l pt-5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:pointer-events-none"
        >
          <FileText class="size-4 shrink-0" aria-hidden="true" />
          <span
            aria-hidden="true"
            class="rotate-180 text-xs font-medium [writing-mode:vertical-rl]"
          >
            Currículo
          </span>
          {#if previewPageBadge}
            <span
              aria-hidden="true"
              class="text-muted-foreground/80 rotate-180 text-[11px] tabular-nums [writing-mode:vertical-rl]"
            >
              {previewPageBadge}
            </span>
          {/if}
        </button>
      {:else if loading}
        <!-- Sized to the open column so the slide-in reveals it instead of squeezing it. -->
        <div
          class="border-border bg-card flex h-dvh w-[45cqw] flex-col gap-4 border-l p-5"
          aria-hidden="true"
        >
          <Skeleton class="h-6 w-40 rounded-md" />
          <Skeleton class="min-h-0 flex-1 rounded-lg" />
        </div>
      {:else if previewData}
        <ResumePreviewPanel
          class="w-[45cqw]"
          mode={previewMode}
          data={previewData}
          sectionOrder={previewSectionOrder}
          density={previewDensity}
          highlights={previewHighlights}
          pdfUrl={pdfPreviewUrl}
          pdfPageCount={application?.pageCount ?? null}
          {pdfFallbackReason}
          docked
          onHide={() => setPreviewHidden(true)}
          onSelectHighlight={handlePreviewHighlightClick}
        />
      {/if}
    </aside>
  {/if}
</div>

{#if showPreviewSheet && previewData}
  <Sheet.Root bind:open={previewSheetOpen}>
    <Sheet.Content
      side="right"
      class="gap-0 overflow-hidden p-0 data-[side=right]:w-[min(92vw,36rem)] data-[side=right]:sm:max-w-xl"
      aria-label="Prévia do currículo"
    >
      <Sheet.Title class="sr-only">Prévia do currículo</Sheet.Title>
      <Sheet.Description class="sr-only">
        Visualização do currículo atual desta candidatura.
      </Sheet.Description>
      <ResumePreviewPanel
        mode={previewMode}
        data={previewData}
        sectionOrder={previewSectionOrder}
        density={previewDensity}
        highlights={previewHighlights}
        pdfUrl={pdfPreviewUrl}
        pdfPageCount={application?.pageCount ?? null}
        {pdfFallbackReason}
        inSheet
        onSelectHighlight={handlePreviewHighlightClick}
        class="h-full border-0"
      />
    </Sheet.Content>
  </Sheet.Root>
{/if}

{#if application?.jobAnalysis}
  <JobDetailsSheet bind:open={jobDetailsOpen} {application} analysis={application.jobAnalysis} />
{/if}
