<script lang="ts">
  import { onMount } from 'svelte';
  import type { ApplicationDetail, ModelChoice, InstructionSkill } from '@contrate-me/shared';
  import JobAnalysisSummary from './job/JobAnalysisSummary.svelte';
  import JobSubmissionForm from './job/JobSubmissionForm.svelte';
  import PreflightBanner from './job/PreflightBanner.svelte';
  import InstructionSkillPicker from './job/InstructionSkillPicker.svelte';
  import {
    defaultInstructionSkillSelection,
    selectedInstructionSkillIds
  } from './job/instruction-skill-selection.js';
  import { ApiError, api } from '../../lib/api/index.js';
  import type { ProfileReadiness } from '../../lib/readiness.js';
  import { router } from '../../lib/router.svelte.js';
  import { toast } from '../../lib/toast.svelte.js';

  interface Props {
    application: ApplicationDetail | null;
    compact?: boolean;
    /** The workspace page shows its own preflight banner above every step. */
    showPreflight?: boolean;
    selectedModel: ModelChoice;
    profileReadiness: ProfileReadiness;
    busy?: boolean;
    apiKeyConfigured: boolean | null;
    onModelChange: (model: ModelChoice) => void;
    onAnalyzed: (app: ApplicationDetail) => void;
    onGoToDiagnosis: () => void;
  }

  let {
    application,
    compact = false,
    showPreflight = true,
    selectedModel,
    profileReadiness,
    busy = $bindable(false),
    apiKeyConfigured,
    onModelChange,
    onAnalyzed,
    onGoToDiagnosis
  }: Props = $props();

  let manualReason = $state<string | null>(null);

  // AI skills for the new application. 'failed' falls back to the API default (active skills).
  let skills = $state<InstructionSkill[]>([]);
  let instructionSkillsState = $state<'loading' | 'ready' | 'failed'>('loading');
  let chosenInstructionSkillIds = $state<string[]>([]);

  onMount(() => {
    if (application) return;
    api
      .listInstructionSkills()
      .then((list) => {
        skills = list;
        chosenInstructionSkillIds = defaultInstructionSkillSelection(list);
        instructionSkillsState = 'ready';
      })
      .catch(() => {
        instructionSkillsState = 'failed';
      });
  });

  const blockedReason = $derived(
    apiKeyConfigured === false
      ? 'Configure a chave da DeepSeek API para analisar a vaga.'
      : !profileReadiness.isReadyForApplications
        ? 'Complete seu Perfil Mestre para analisar a vaga.'
        : null
  );
  let analyzing = $state(false);
  // Analysis and diagnosis run back to back so the user lands directly on the diagnosis.
  let analyzePhase = $state<'analysis' | 'assessment'>('analysis');

  async function submitJob(payload: { jobUrl?: string; rawJobText?: string }) {
    if (analyzing) return;

    busy = true;
    analyzing = true;
    analyzePhase = 'analysis';
    manualReason = null;
    try {
      const created = await api.createApplication({
        ...payload,
        ...selectedModel,
        instructionSkillIds:
          instructionSkillsState === 'ready'
            ? selectedInstructionSkillIds(skills, chosenInstructionSkillIds)
            : undefined
      });

      analyzePhase = 'assessment';
      let result = created;
      try {
        result = await api.assessFit(created.id, selectedModel);
        toast.success('Vaga analisada e comparada com seu perfil!');
      } catch (err) {
        // The analysis is already saved; the user can retry the diagnosis from step 2.
        toast.error(
          `Vaga analisada, mas o diagnóstico falhou: ${
            err instanceof Error ? err.message : 'erro desconhecido'
          }. Tente gerar novamente.`
        );
      }
      onAnalyzed(result);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MANUAL_PASTE_REQUIRED') {
        manualReason = err.message;
      } else {
        toast.error(err instanceof Error ? err.message : 'Erro ao analisar vaga');
      }
    } finally {
      busy = false;
      analyzing = false;
    }
  }
</script>

{#snippet preflight()}
  <PreflightBanner
    profileReady={profileReadiness.isReadyForApplications}
    {apiKeyConfigured}
    onGoToProfile={() => router.navigate('/profile')}
    onGoToSettings={() => router.navigate('/settings')}
  />
{/snippet}

<div class="space-y-6">
  {#if !compact && showPreflight}
    {@render preflight()}
  {/if}

  {#if !application}
    <JobSubmissionForm
      {compact}
      {selectedModel}
      {analyzing}
      {manualReason}
      {blockedReason}
      {analyzePhase}
      {onModelChange}
      onSubmit={submitJob}
    >
      {#if instructionSkillsState === 'ready' && skills.length > 0}
        <InstructionSkillPicker
          {skills}
          selected={chosenInstructionSkillIds}
          disabled={analyzing}
          onchange={(next) => (chosenInstructionSkillIds = next)}
        />
      {:else if instructionSkillsState === 'failed'}
        <p class="text-muted-foreground text-xs">
          Não foi possível carregar suas skills de IA. As skills ativas serão usadas.
        </p>
      {/if}
    </JobSubmissionForm>
  {:else if application.jobAnalysis}
    <JobAnalysisSummary {application} analysis={application.jobAnalysis} {onGoToDiagnosis} />
  {/if}
  {#if compact}
    {@render preflight()}
  {/if}
</div>
