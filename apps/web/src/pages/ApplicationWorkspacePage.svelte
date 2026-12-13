<script lang="ts">
  import IconButton from '../components/ui/IconButton.svelte';
  import { onMount } from 'svelte';
  import { ArrowLeft } from '@lucide/svelte';
  import { DEFAULT_MODEL_CHOICE, DEFAULT_RESUME_SECTION_ORDER } from '@contrate-me/shared';
  import type {
    ApplicationDetail,
    ApplicationTrackingStatus,
    ModelChoice,
    DensityPreset,
    GenerateProgressEvent
  } from '@contrate-me/shared';
  import ApplicationStatusMenu from '../features/applications/ApplicationStatusMenu.svelte';
  import FitDiagnosisStep from '../features/applications/fit/FitDiagnosisStep.svelte';
  import { resolveFit } from '../features/applications/fit/fit-evidence.js';
  import InteractiveReviewStep from '../features/applications/InteractiveReviewStep.svelte';
  import JobInputStep from '../features/applications/JobInputStep.svelte';
  import OutputWorkspaceStep from '../features/applications/OutputWorkspaceStep.svelte';
  import WorkspaceStepper, {
    type WorkspaceStep
  } from '../features/applications/WorkspaceStepper.svelte';
  import { workspaceState } from '../features/applications/workspace-state.js';
  import { getMatchBadgeClass } from '../features/applications/history/application-status.js';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { api } from '../lib/api/index.js';
  import { appState } from '../lib/app-state.svelte.js';
  import ErrorAlert from '../components/ui/ErrorAlert.svelte';
  import { evaluateProfileReadiness } from '../lib/readiness.js';
  import { router } from '../lib/router.svelte.js';
  import { toast } from '../lib/toast.svelte.js';
  import { registerUnsavedGuard } from '../lib/unsaved-guard.svelte.js';

  interface Props {
    applicationId: string | null;
  }

  let { applicationId }: Props = $props();

  let step = $state<WorkspaceStep>(1);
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
        if (appData.status === 'reviewing' && appData.tailoringPlan) {
          step = 3;
        } else if (appData.hasDocx || appData.hasPdf) {
          goToStep(4);
        } else if (appData.tailoringPlan) {
          step = 3;
        } else if (appData.jobAnalysis) {
          step = 2;
        } else {
          step = 1;
        }
      }
    } catch (err) {
      loadError = err instanceof Error ? err.message : 'Erro ao carregar candidatura';
    } finally {
      loading = false;
    }
  }

  function goToStep(next: WorkspaceStep) {
    if (next === 4) outputOpened = true;
    step = next;
  }

  function updateApplication(updated: ApplicationDetail) {
    const summaryChanged =
      application?.status !== updated.status || application?.matchScore !== updated.matchScore;
    application = updated;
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
      goToStep(4);
      progressEvents = [];
      const finalApp = await api.generateStream(targetApp.id, { densityPreset }, (evt) => {
        progressEvents = [...progressEvents, evt];
        if (evt.stage === 'error') toast.error(evt.message);
      });
      if (finalApp) {
        application = finalApp;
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

  onMount(() => {
    void init();
    return registerUnsavedGuard({
      isDirty: () => reviewDirty,
      confirm: () => ({
        title: 'Alterações não salvas',
        message: 'Salve o rascunho da revisão para manter suas edições.',
        confirmLabel: 'Sair sem salvar',
        variant: 'warning'
      })
    });
  });
</script>

<div class="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
  <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
    <div class="flex min-w-0 flex-1 basis-72 items-start gap-3">
      <IconButton
        variant="outline"
        size="icon"
        onclick={() => router.navigate('/applications')}
        class="mt-0.5 shrink-0 rounded-xl"
        label="Voltar para Candidaturas"
        aria-label="Voltar para Candidaturas"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
      </IconButton>
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <h1
            class="text-foreground min-w-0 truncate text-xl font-semibold tracking-tight sm:text-2xl"
            title={application?.jobTitle}
          >
            {application ? application.jobTitle : 'Nova Candidatura'}
          </h1>
          {#if application && application.matchScore !== null}
            <Badge
              variant="outline"
              class={`shrink-0 text-xs font-semibold ${getMatchBadgeClass(application.matchScore)}`}
            >
              Match {application.matchScore}%
            </Badge>
          {/if}
          {#if application}
            <ApplicationStatusMenu item={application} onTrack={trackApplication} />
          {/if}
        </div>
        {#if application?.companyName}
          <p class="text-muted-foreground truncate text-xs">
            {application.companyName}
          </p>
        {:else if !application}
          <p class="text-muted-foreground text-xs">
            Cole uma vaga, revise a adaptação da IA e gere seu currículo em Word e PDF.
          </p>
        {/if}
      </div>
    </div>

    <!-- Hidden while loading: the step isn't known yet and would flash "Vaga & Análise". -->
    {#if !loading}
      <WorkspaceStepper
        currentStep={step}
        disabled={workspace.busy}
        hasJobAnalysis={Boolean(application?.jobAnalysis)}
        hasDiagnosis={Boolean(resolveFit(application))}
        reviewUpToDate={workspace.reviewCurrent}
        isGenerated={workspace.outputCurrent}
        canOpenReview={workspace.canOpenReview}
        canOpenOutput={workspace.canOpenOutput}
        onSelectStep={goToStep}
      />
    {/if}
  </div>

  {#if loading}
    <Card.Root class="rounded-2xl py-12" aria-busy="true">
      <Card.Content class="text-muted-foreground text-center text-sm">
        Carregando workspace...
      </Card.Content>
    </Card.Root>
  {:else if loadError}
    <ErrorAlert
      title="Não foi possível carregar a candidatura."
      message={loadError}
      onRetry={init}
    />
  {:else if profile}
    {#if step === 1}
      <JobInputStep
        {application}
        {selectedModel}
        {profileReadiness}
        apiKeyConfigured={appState.apiKeyConfigured}
        bind:busy={jobBusy}
        onModelChange={(m) => (selectedModel = m)}
        onAnalyzed={(created) => {
          updateApplication(created);
          goToStep(2);
          router.navigate(`/applications/${created.id}`, true);
        }}
        onGoToDiagnosis={() => goToStep(2)}
      />
    {/if}
    {#if step === 2 && application?.jobAnalysis}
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
          goToStep(3);
        }}
        onGoToReview={() => goToStep(3)}
      />
    {/if}
    {#if application?.tailoringPlan}
      <div hidden={step !== 3}>
        <InteractiveReviewStep
          {application}
          {profile}
          {selectedModel}
          active={step === 3}
          onModelChange={(m) => (selectedModel = m)}
          bind:dirty={reviewDirty}
          bind:busy={reviewBusy}
          onUpdated={updateApplication}
          onApproveAndGenerate={(savedApp) => runGeneration(savedApp)}
          onOpenDiagnosis={() => goToStep(2)}
        />
      </div>
    {/if}
    {#if outputOpened && application}
      <div hidden={step !== 4}>
        <OutputWorkspaceStep
          {application}
          {generating}
          {progressEvents}
          warning={workspace.warning}
          canRegenerate={workspace.canRegenerate}
          defaultSectionOrder={appState.settings?.defaultSectionOrder ??
            DEFAULT_RESUME_SECTION_ORDER}
          onPlanSaved={updateApplication}
          onEdit={() => goToStep(3)}
          onRegenerate={(density) => {
            if (workspace.canRegenerate && application) void runGeneration(application, density);
          }}
        />
      </div>
    {/if}
  {/if}
</div>
