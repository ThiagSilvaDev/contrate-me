<script lang="ts">
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import { tick, untrack } from 'svelte';
  import {
    ArrowRight,
    Ellipsis,
    FileText,
    IdCard,
    Save,
    Sparkles,
    TriangleAlert
  } from '@lucide/svelte';
  import {
    applyResumeEdits,
    hasPlanProfileDrift,
    lintPlan,
    MAX_PROFILE_HEADLINE_LENGTH,
    MAX_PROFILE_SUMMARY_LENGTH,
    NO_REFINEMENT_CHANGES_NOTE,
    planProfileDrift,
    withPlanHeadline,
    type ApplicationDetail,
    type ModelChoice,
    type FullProfile,
    type TailoringPlan
  } from '@contrate-me/shared';
  import * as Tabs from '$lib/components/ui/tabs/index.js';
  import AiAssistantPanel, { type AssistantSuggestion } from './review/AiAssistantPanel.svelte';
  import RequirementCoveragePanel from './review/RequirementCoveragePanel.svelte';
  import ReviewCredentialsSection from './review/ReviewCredentialsSection.svelte';
  import ReviewExperiencesSection from './review/ReviewExperiencesSection.svelte';
  import ReviewProjectsSection from './review/ReviewProjectsSection.svelte';
  import ReviewResumeDetails from './review/ReviewResumeDetails.svelte';
  import ReviewSkillsSection from './review/ReviewSkillsSection.svelte';
  import ReviewTextItemCard from './review/ReviewTextItemCard.svelte';
  import { diffPlans, visiblePlanIds, type PlanChange } from './review/plan-changes.js';
  import { provideReviewAssist } from './review/review-assist.svelte.js';
  import {
    buildEvidenceIndex,
    highlightedRequirementIds,
    keywordInstruction,
    requirementInstruction,
    resolveEvidence,
    resolveFit,
    reviewItemId,
    sortRequirements,
    targetedRequirementIds
  } from './fit/fit-evidence.js';
  import {
    computeKeywordCoverage,
    computeDecisionSummary,
    countReviewChanges,
    createEmptyTailoringPlan,
    hasProposalAiChange
  } from './review/review-metrics.js';
  import { acceptSavedPlan, copyReviewPlan, sameReviewValue } from './review/review-draft.js';
  import { appliedInstructionSkillsLabel } from './presentation.js';
  import { api } from '../../lib/api/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import StepActionBar from './workspace/StepActionBar.svelte';
  import { confirmDialog } from '../../lib/confirm.svelte.js';
  import { toast } from '../../lib/toast.svelte.js';

  interface Props {
    application: ApplicationDetail;
    profile: FullProfile;
    selectedModel: ModelChoice;
    dirty: boolean;
    busy: boolean;
    /** True while this step is the visible one (enables keyboard shortcuts). */
    active?: boolean;
    onModelChange: (model: ModelChoice) => void;
    onDraftPlanChange?: (plan: TailoringPlan) => void;
    onUpdated: (app: ApplicationDetail) => void;
    onApproveAndGenerate: (savedApp: ApplicationDetail) => void;
    onOpenDiagnosis: () => void;
  }

  let {
    application,
    profile,
    selectedModel,
    dirty = $bindable(false),
    busy = $bindable(false),
    active = true,
    onModelChange,
    onDraftPlanChange,
    onUpdated,
    onApproveAndGenerate,
    onOpenDiagnosis
  }: Props = $props();

  let plan = $state<TailoringPlan>(createEmptyTailoringPlan());
  let savedPlan = $state<TailoringPlan | null>(null);
  let lastIncomingPlan: TailoringPlan | null = null;
  let lastApplicationId: string | null = null;
  let lastShownApplicationId: string | null = null;
  let draftVersion = 0;
  let refining = $state(false);
  // Plan as saved right before the last AI refinement, so it can be reverted.
  let planBeforeRefine = $state<TailoringPlan | null>(null);
  let saving = $state(false);
  // The review opens on the changes; "Tudo" lists every bullet.
  let showAll = $state(false);
  // The per-application resume data (contact, roles, dates, links) lives in its own tab.
  let tab = $state<'review' | 'details'>('review');
  const tabs = [
    { id: 'review', label: 'Revisão interativa', icon: Sparkles },
    { id: 'details', label: 'Dados do currículo', icon: FileText }
  ] as const;
  let assistantDraft = $state('');
  let assistant: ReturnType<typeof AiAssistantPanel> | undefined = $state();
  // What the last AI refinement changed, highlighted in the content until the next one.
  let lastChanges = $state<PlanChange[] | null>(null);
  const changedIds = $derived(new Set(lastChanges?.map(({ itemId }) => itemId) ?? []));

  const hasUnsavedChanges = $derived.by(() => {
    return savedPlan !== null && !sameReviewValue(plan, savedPlan);
  });

  const generateBlockedReason = $derived(refining ? 'Aguarde o refinamento da IA terminar.' : null);

  const reviewedProfile = $derived(applyResumeEdits(profile, plan.resumeEdits));
  // The plan keeps the texts it was proposed from; later profile edits need a new proposal.
  const profileDrift = $derived(application.tailoringPlan ? planProfileDrift(plan, profile) : null);
  const profileDriftSummary = $derived.by(() => {
    if (!profileDrift || !hasPlanProfileDrift(profileDrift)) return null;
    const { changed, added, removed } = profileDrift;
    return [
      changed ? `${changed} ${changed === 1 ? 'texto alterado' : 'textos alterados'}` : '',
      added ? `${added} ${added === 1 ? 'item novo' : 'itens novos'}` : '',
      removed ? `${removed} ${removed === 1 ? 'item removido' : 'itens removidos'}` : ''
    ]
      .filter(Boolean)
      .join(', ');
  });
  const changeCount = $derived(countReviewChanges(plan));
  const hasAiSuggestions = $derived(
    [...plan.experiences, ...plan.projects].some(({ bullets }) =>
      bullets.some(({ original, proposed }) => hasProposalAiChange(original, proposed))
    )
  );
  const decisionSummary = $derived(computeDecisionSummary(plan));
  // Writing hints never block saving or generating the résumé.
  const writingWarningCount = $derived(lintPlan(plan).length);
  const keywordCoverage = $derived(
    computeKeywordCoverage(plan, application.jobAnalysis?.keywords ?? [])
  );
  const fit = $derived(resolveFit(application));
  const instructionSkillsLabel = $derived(appliedInstructionSkillsLabel(application));
  const highlightedIds = $derived(highlightedRequirementIds(plan, fit?.requirements ?? []));
  const evidenceIndex = $derived(buildEvidenceIndex(reviewedProfile));
  const visibleIds = $derived(visiblePlanIds(plan));
  // Bullets of a hidden record are not rendered, so a jump falls back to the record.
  const parentTargets = $derived(
    new Map([
      ...[...plan.experiences, ...plan.projects].flatMap((record) =>
        record.bullets.map((bullet) => [reviewItemId(bullet.id), reviewItemId(record.id)] as const)
      ),
      ...plan.skillCategories.map((cat) => [reviewItemId(cat.id), 'review-skills'] as const)
    ])
  );

  const suggestions = $derived.by<AssistantSuggestion[]>(() => {
    const fromRequirements = sortRequirements(fit?.requirements ?? [])
      .filter(
        ({ id, focus, status }) =>
          !highlightedIds.has(id) &&
          (focus === 'highlight' || (focus === 'normal' && status === 'partial'))
      )
      .slice(0, 2)
      .map((requirement) => ({
        label: `Destacar “${requirement.text}”`,
        instruction: requirementInstruction(
          requirement,
          resolveEvidence(requirement, evidenceIndex)
        )
      }));
    const fromKeywords = keywordCoverage.missing.slice(0, 1).map((keyword) => ({
      label: `Usar a palavra-chave “${keyword}”`,
      instruction: keywordInstruction(keyword)
    }));
    // Three at most: the requirement and keyword ones are specific to this job.
    return [
      ...fromRequirements,
      ...fromKeywords,
      {
        label: 'Deixar os bullets mais concisos',
        instruction: 'Deixe os bullets mais concisos e objetivos, sem perder fatos.'
      },
      {
        label: 'Enfatizar resultados e métricas',
        instruction:
          'Enfatize resultados mensuráveis e impacto técnico, usando apenas números que já estão no perfil.'
      }
    ].slice(0, 3);
  });

  function askAssistant(instruction: string) {
    tab = 'review';
    assistantDraft = instruction;
    assistant?.focus();
  }

  provideReviewAssist({
    ask: askAssistant,
    changed: (itemId) => changedIds.has(itemId),
    get showAll() {
      return showAll;
    }
  });

  $effect(() => {
    const id = application.id;
    const incoming = application.tailoringPlan;
    if (!incoming) return;
    // Plans stored before the headline proposal get their headline item here.
    const basics = untrack(() => profile.basics);
    const cloned = copyReviewPlan(withPlanHeadline($state.snapshot(incoming), basics));
    untrack(() => {
      if (id !== lastApplicationId || !sameReviewValue(cloned, lastIncomingPlan)) {
        lastApplicationId = id;
        lastIncomingPlan = cloned;
        draftVersion += 1;
        plan = copyReviewPlan(cloned);
        savedPlan = copyReviewPlan(cloned);
        if (id !== lastShownApplicationId) {
          lastShownApplicationId = id;
          showAll = countReviewChanges(cloned) === 0;
        }
        planBeforeRefine = null;
        lastChanges = null;
      }
    });
  });

  $effect(() => {
    dirty = hasUnsavedChanges;
  });
  $effect(() => {
    busy = saving || refining;
  });
  $effect(() => {
    if (!savedPlan) return;
    onDraftPlanChange?.($state.snapshot(plan));
  });

  async function persistPlan(
    silent = false,
    replacement?: TailoringPlan
  ): Promise<ApplicationDetail | null> {
    saving = true;
    const version = draftVersion;
    const applicationId = application.id;
    const current = copyReviewPlan($state.snapshot(plan));
    const submitted = replacement ? copyReviewPlan(replacement) : current;
    try {
      const updated = await api.saveTailoringPlan(applicationId, submitted);
      if (version !== draftVersion || applicationId !== application.id || !updated.tailoringPlan)
        return null;
      const accepted = acceptSavedPlan($state.snapshot(plan), current, updated.tailoringPlan);
      plan = accepted.plan;
      savedPlan = accepted.baseline;
      lastIncomingPlan = copyReviewPlan(accepted.baseline);
      onUpdated(updated);
      if (!silent) toast.success('Revisão salva!');
      return updated;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar revisão');
      return null;
    } finally {
      saving = false;
    }
  }

  async function sendRefinement(instruction: string): Promise<boolean> {
    const trimmed = instruction.trim();
    if (trimmed.length < 3) {
      toast.error('Escreva uma instrução de ajuste para o DeepSeek.');
      return false;
    }
    refining = true;
    try {
      const saved = await persistPlan(true);
      if (!saved?.tailoringPlan) return false;
      const beforeRefine = copyReviewPlan(saved.tailoringPlan);
      const version = draftVersion;
      const applicationId = application.id;
      const updated = await api.refineTailoring(
        applicationId,
        trimmed,
        selectedModel,
        targetedRequirementIds(trimmed, fit?.requirements ?? [])
      );
      if (version !== draftVersion || applicationId !== application.id || !updated.tailoringPlan)
        return false;
      const accepted = acceptSavedPlan($state.snapshot(plan), beforeRefine, updated.tailoringPlan);
      plan = accepted.plan;
      savedPlan = accepted.baseline;
      lastIncomingPlan = copyReviewPlan(accepted.baseline);
      onUpdated(updated);
      const result = updated.tailoringPlan.refinementHistory.at(-1);
      if (result?.note === NO_REFINEMENT_CHANGES_NOTE) {
        toast.push(
          'O DeepSeek não encontrou um ajuste aplicável. Você pode editar a instrução e tentar novamente.'
        );
        return false;
      }
      planBeforeRefine = beforeRefine;
      lastChanges = diffPlans(beforeRefine, accepted.baseline);
      const count = lastChanges.length;
      toast.success(
        count
          ? `A IA ajustou ${count} ${count === 1 ? 'item' : 'itens'}.`
          : 'Plano ajustado pela IA!'
      );
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao refinar plano');
      return false;
    } finally {
      refining = false;
    }
  }

  async function undoRefinement() {
    if (!planBeforeRefine || refining || saving) return;
    if (hasUnsavedChanges) {
      const confirmed = await confirmDialog.ask({
        title: 'Desfazer ajuste da IA?',
        message:
          'O plano voltará ao estado anterior ao último ajuste da IA. Suas edições feitas depois disso serão descartadas.',
        confirmLabel: 'Desfazer ajuste',
        variant: 'warning'
      });
      if (!confirmed) return;
    }
    if (!planBeforeRefine) return;
    if (await persistPlan(true, $state.snapshot(planBeforeRefine))) {
      planBeforeRefine = null;
      lastChanges = null;
      toast.success('Último ajuste da IA desfeito.');
    }
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!active || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
    event.preventDefault();
    if (!saving && !refining && hasUnsavedChanges) void persistPlan(false);
  }

  async function handleGenerate() {
    if (saving || generateBlockedReason) return;
    const saved = await persistPlan(true);
    if (saved) {
      onApproveAndGenerate(saved);
    }
  }

  function applyBulkDecision(mode: 'approved' | 'original') {
    for (const exp of plan.experiences) {
      for (const bullet of exp.bullets) {
        bullet.decision = mode;
        bullet.finalText = mode === 'approved' ? bullet.proposed : bullet.original;
      }
    }
    for (const proj of plan.projects) {
      for (const bullet of proj.bullets) {
        bullet.decision = mode;
        bullet.finalText = mode === 'approved' ? bullet.proposed : bullet.original;
      }
    }
  }

  export async function jumpTo(targetId: string, targetTab: 'review' | 'details' = 'review') {
    if (tab !== targetTab) {
      tab = targetTab;
      await tick();
    }
    if (targetTab === 'review' && !document.getElementById(targetId) && !showAll) {
      // The target may be an unchanged bullet the changes view leaves out.
      showAll = true;
      await tick();
    }
    const fallback = parentTargets.get(targetId);
    const element =
      document.getElementById(targetId) ?? (fallback ? document.getElementById(fallback) : null);
    if (!element) return;
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    element.classList.remove('review-flash');
    // Restart the animation when the same item is chosen twice in a row.
    void element.offsetWidth;
    element.classList.add('review-flash');
    element.addEventListener('animationend', () => element.classList.remove('review-flash'), {
      once: true
    });
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="@container space-y-4" inert={saving || refining}>
  {#if profileDriftSummary}
    <div
      role="status"
      class="bg-warning/10 text-warning flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm"
    >
      <p>
        Seu currículo base mudou depois desta proposta ({profileDriftSummary}). A revisão continua
        com os textos da época da proposta; gere uma nova proposta no Diagnóstico para incluir as
        mudanças.
      </p>
      <Button variant="outline" size="sm" class="text-xs" onclick={onOpenDiagnosis}>
        Abrir diagnóstico
      </Button>
    </div>
  {/if}
  <Tabs.Root value={tab} onValueChange={(value) => (tab = value as typeof tab)}>
    <Tabs.List
      variant="line"
      aria-label="Partes da revisão"
      class="border-border h-auto w-full justify-start gap-4 rounded-none border-b p-0 group-data-horizontal/tabs:h-auto"
    >
      {#each tabs as item (item.id)}
        <Tabs.Trigger
          value={item.id}
          id={`review-tab-${item.id}`}
          aria-controls={`review-panel-${item.id}`}
          class="after:bg-primary data-active:text-foreground min-h-10 flex-none gap-1.5 rounded-none px-0.5 text-sm font-semibold group-data-horizontal/tabs:after:bottom-[-1px]"
        >
          <item.icon class="size-3.5" aria-hidden="true" />
          {item.label}
          {#if item.id === 'details' && plan.resumeEdits}
            <span class="bg-primary size-1.5 rounded-full" title="Editado nesta candidatura"></span>
            <span class="sr-only">(editado)</span>
          {/if}
        </Tabs.Trigger>
      {/each}
    </Tabs.List>
  </Tabs.Root>
  {#if instructionSkillsLabel}
    <p class="text-muted-foreground flex items-center gap-1.5 text-xs">
      <Sparkles class="size-3.5 shrink-0" aria-hidden="true" />
      {instructionSkillsLabel}
    </p>
  {/if}

  <div
    id="review-panel-details"
    role="tabpanel"
    aria-labelledby="review-tab-details"
    hidden={tab !== 'details'}
    class="panel"
  >
    <ReviewResumeDetails
      {plan}
      {profile}
      onchange={(edits) => {
        if (edits) plan.resumeEdits = edits;
        else delete plan.resumeEdits;
      }}
    />
  </div>

  <div
    id="review-panel-review"
    role="tabpanel"
    aria-labelledby="review-tab-review"
    hidden={tab !== 'review'}
    class="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_20rem]"
  >
    <div class="min-w-0 @4xl:col-start-1 @4xl:row-start-1">
      <RequirementCoveragePanel
        {fit}
        {highlightedIds}
        {evidenceIndex}
        {visibleIds}
        {keywordCoverage}
        onJumpTo={jumpTo}
        onAsk={askAssistant}
        {onOpenDiagnosis}
      />
    </div>

    <aside class="min-w-0 self-stretch @4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1">
      <div class="@4xl:sticky @4xl:top-4">
        <AiAssistantPanel
          bind:this={assistant}
          bind:draft={assistantDraft}
          {selectedModel}
          {refining}
          {suggestions}
          refinementHistory={plan.refinementHistory}
          {lastChanges}
          {onModelChange}
          onRefine={sendRefinement}
          onJumpTo={jumpTo}
          onUndo={planBeforeRefine ? undoRefinement : undefined}
        />
      </div>
    </aside>

    <div
      aria-label="Conteúdo do currículo"
      role="group"
      class="panel divide-border @container min-w-0 divide-y @4xl:col-start-1 @4xl:row-start-2"
    >
      <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-5">
        <div
          role="group"
          aria-label="Itens exibidos"
          class="border-border bg-muted/50 inline-flex rounded-lg border p-0.5 text-xs"
        >
          {#each [{ all: false, label: `Alterações (${changeCount})` }, { all: true, label: 'Tudo' }] as option (option.label)}
            <button
              type="button"
              aria-pressed={showAll === option.all}
              onclick={() => (showAll = option.all)}
              class={[
                'min-h-7 rounded-md px-2.5 font-medium transition',
                showAll === option.all
                  ? 'bg-foreground/[0.08] text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              ]}
            >
              {option.label}
            </button>
          {/each}
        </div>
        {#if hasAiSuggestions}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger
              aria-label="Ações para todos os bullets"
              class="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-7 items-center justify-center rounded-md transition"
            >
              <Ellipsis class="size-4" aria-hidden="true" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" class="w-auto min-w-56">
              <DropdownMenu.Item onclick={() => applyBulkDecision('approved')}>
                Aceitar todas as sugestões da IA
              </DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => applyBulkDecision('original')}>
                Voltar todos os bullets ao original
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        {/if}
      </div>
      {#if plan.headline}
        <ReviewTextItemCard
          bind:item={plan.headline}
          id="review-headline"
          itemId="headline"
          lintKind="headline"
          title="Título Profissional"
          icon={IdCard}
          versionLabel="Versão do título"
          fieldLabel="Texto final do título profissional"
          maxlength={MAX_PROFILE_HEADLINE_LENGTH}
          rows={1}
        />
      {/if}
      <ReviewTextItemCard
        bind:item={plan.summary}
        id="review-summary"
        itemId="summary"
        lintKind="summary"
        title="Resumo Profissional"
        icon={FileText}
        versionLabel="Versão do resumo"
        fieldLabel="Texto final do resumo profissional"
        maxlength={MAX_PROFILE_SUMMARY_LENGTH}
      />

      <ReviewExperiencesSection
        bind:experiences={plan.experiences}
        profileExperiences={reviewedProfile.experiences}
      />

      <ReviewProjectsSection
        bind:projects={plan.projects}
        profileProjects={reviewedProfile.projects}
      />

      <ReviewSkillsSection bind:skillCategories={plan.skillCategories} />

      <ReviewCredentialsSection
        profile={reviewedProfile}
        bind:selectedEducationIds={plan.selectedEducationIds}
        bind:selectedLanguageIds={plan.selectedLanguageIds}
        bind:selectedCertificationIds={plan.selectedCertificationIds}
      />
    </div>
  </div>

  <StepActionBar label="Ações da revisão">
    {#snippet start()}
      {#if hasUnsavedChanges}
        <Badge variant="outline" class="border-warning/30 bg-warning/10 text-warning font-medium">
          <span class="bg-warning size-1.5 rounded-full" aria-hidden="true"></span>
          Alterações não salvas
        </Badge>
      {/if}
      {#if generateBlockedReason}
        <span class="text-warning font-medium" role="status">
          {generateBlockedReason}
        </span>
      {:else}
        <span title="Itens incluídos no currículo: resumo e bullets selecionados">
          <strong class="text-primary font-semibold tabular-nums"
            >{decisionSummary.aiRewrites}</strong
          >
          {decisionSummary.aiRewrites === 1 ? 'reescrita da IA' : 'reescritas da IA'} ·
          <strong class="text-foreground font-semibold tabular-nums"
            >{decisionSummary.edited}</strong
          >
          {decisionSummary.edited === 1 ? 'editado' : 'editados'} por você ·
          <strong class="text-foreground font-semibold tabular-nums"
            >{decisionSummary.original}</strong
          >
          {decisionSummary.original === 1 ? 'original' : 'originais'}
        </span>
        {#if writingWarningCount > 0}
          <span
            class="text-warning inline-flex items-center gap-1"
            title="Clichês, bullets longos ou curtos e outros pontos de escrita para revisar. Não impede gerar o currículo."
          >
            <TriangleAlert class="size-3.5" aria-hidden="true" />
            {writingWarningCount}
            {writingWarningCount === 1 ? 'sugestão de escrita' : 'sugestões de escrita'}
          </span>
        {/if}
      {/if}
    {/snippet}
    {#snippet end()}
      <Button
        variant="outline"
        onclick={() => persistPlan(false)}
        disabled={saving || refining || !hasUnsavedChanges}
        title="Salvar rascunho (Ctrl+S)"
        aria-label="Salvar rascunho"
        class="rounded-lg"
      >
        <Save class="size-3.5" aria-hidden="true" />
        <span class="hidden sm:inline">Salvar rascunho</span>
      </Button>
      <Button
        size="lg"
        onclick={handleGenerate}
        disabled={saving || Boolean(generateBlockedReason)}
        title={generateBlockedReason ?? undefined}
        class="rounded-xl px-4"
      >
        <span class="hidden sm:inline">Aprovar e gerar currículo</span>
        <span class="sm:hidden">Aprovar e gerar</span>
        <ArrowRight class="size-4" aria-hidden="true" />
      </Button>
    {/snippet}
  </StepActionBar>
</div>
