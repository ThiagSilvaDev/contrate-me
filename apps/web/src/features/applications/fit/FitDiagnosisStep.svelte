<script lang="ts">
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import {
    ArrowRight,
    BrainCircuit,
    ChevronDown,
    ListChecks,
    LoaderCircle,
    MessageCircleQuestion,
    RefreshCw,
    Star,
    EyeOff,
    UserPen
  } from '@lucide/svelte';
  import {
    type ApplicationDetail,
    type ModelChoice,
    type FitRequirement,
    type FullProfile,
    type RequirementFocus
  } from '@contrate-me/shared';
  import ModelSelector from '../../../components/ui/ModelSelector.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Tabs from '$lib/components/ui/tabs/index.js';
  import StepActionBar from '../workspace/StepActionBar.svelte';
  import EvidenceQuestionsPanel from './EvidenceQuestionsPanel.svelte';
  import { api } from '../../../lib/api/index.js';
  import { confirmDialog } from '../../../lib/confirm.svelte.js';
  import { router } from '../../../lib/router.svelte.js';
  import { toast } from '../../../lib/toast.svelte.js';
  import {
    buildEvidenceIndex,
    countFit,
    resolveEvidence,
    resolveFit,
    sortRequirements
  } from './fit-evidence.js';
  import { FIT_STATUS, FOCUS_OPTIONS, PRIORITY_LABEL } from './fit-presentation.js';

  interface Props {
    application: ApplicationDetail;
    profile: FullProfile;
    selectedModel: ModelChoice;
    reviewDirty: boolean;
    blockedReason: string | null;
    busy?: boolean;
    onModelChange: (model: ModelChoice) => void;
    onUpdated: (app: ApplicationDetail) => void;
    onProposeReady: (app: ApplicationDetail) => void;
    onGoToReview: () => void;
  }

  let {
    application,
    profile,
    selectedModel,
    reviewDirty,
    blockedReason,
    busy = $bindable(false),
    onModelChange,
    onUpdated,
    onProposeReady,
    onGoToReview
  }: Props = $props();

  let assessing = $state(false);
  let proposing = $state(false);
  let savingFocusId = $state<string | null>(null);
  let questionsBusy = $state(false);
  // Requirements and the evidence questions are two views of the same diagnosis.
  let view = $state<'requirements' | 'questions'>('requirements');
  // Focus edited after the current proposal was made: the review does not reflect it yet.
  let focusChangedSincePlan = $state(false);

  const fit = $derived(resolveFit(application));
  // Diagnoses copied from legacy plans have synthetic ids the API cannot update.
  const canEditFocus = $derived(Boolean(application.fitAssessment));
  const counts = $derived(countFit(fit?.requirements ?? []));
  const evidenceIndex = $derived(buildEvidenceIndex(profile));
  const hasPlan = $derived(Boolean(application.tailoringPlan));
  const working = $derived(assessing || proposing || savingFocusId !== null || questionsBusy);
  const questions = $derived(application.evidenceQuestions?.questions ?? []);
  const answeredCount = $derived(questions.filter(({ answer }) => answer.trim()).length);
  const weakCount = $derived(
    (fit?.requirements ?? []).filter(
      ({ status, focus }) => status !== 'supported' && focus !== 'ignore'
    ).length
  );
  const canAskQuestions = $derived(canEditFocus && (fit?.requirements.length ?? 0) > 0);

  const groups = $derived.by(() => {
    const sorted = sortRequirements(fit?.requirements ?? []);
    return [
      {
        status: 'missing' as const,
        title: 'Lacunas',
        description:
          'Seu Perfil Mestre não comprova estes requisitos. Se você tem essa experiência, adicione-a ao perfil e reavalie; a IA nunca inventa fatos.',
        items: sorted.filter(({ status }) => status === 'missing')
      },
      {
        status: 'partial' as const,
        title: 'Evidência parcial',
        description:
          'O perfil comprova só parte destes requisitos. Marque "Destacar" para a proposta dar mais visibilidade às evidências.',
        items: sorted.filter(({ status }) => status === 'partial')
      },
      {
        status: 'supported' as const,
        title: 'Comprovados',
        description: 'Requisitos que o seu perfil já comprova, com as evidências usadas.',
        items: sorted.filter(({ status }) => status === 'supported')
      }
    ].filter(({ items }) => items.length > 0);
  });

  const assessedLabel = $derived.by(() => {
    if (!fit?.assessedAt) return null;
    const date = new Date(fit.assessedAt);
    return Number.isNaN(date.getTime())
      ? null
      : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  });

  $effect(() => {
    busy = working;
  });

  let assessError = $state<string | null>(null);
  let autoAssessed = false;

  async function assess(automatic = false) {
    if (working || blockedReason) return;
    assessing = true;
    assessError = null;
    try {
      const updated = await api.assessFit(application.id, selectedModel);
      onUpdated(updated);
      if (hasPlan) focusChangedSincePlan = true;
      if (!automatic) toast.success('Diagnóstico atualizado com o seu perfil atual.');
    } catch (err) {
      assessError = err instanceof Error ? err.message : 'Erro ao avaliar aderência';
      if (!automatic) toast.error(assessError);
    } finally {
      assessing = false;
    }
  }

  // A job without a diagnosis (older application, or the first attempt failed) is
  // assessed as soon as this step opens; a failure leaves a retry button instead of looping.
  $effect(() => {
    if (fit || blockedReason || autoAssessed) return;
    autoAssessed = true;
    void assess(true);
  });

  async function setFocus(requirement: FitRequirement, focus: RequirementFocus) {
    if (working || requirement.focus === focus) return;
    savingFocusId = requirement.id;
    try {
      onUpdated(await api.saveFitFocus(application.id, { [requirement.id]: focus }));
      if (hasPlan) focusChangedSincePlan = true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar o foco');
    } finally {
      savingFocusId = null;
    }
  }

  async function propose() {
    if (working || blockedReason) return;
    if (hasPlan) {
      const confirmed = await confirmDialog.ask({
        title: 'Regerar proposta com este diagnóstico',
        message: reviewDirty
          ? 'A nova proposta substituirá a revisão atual e descartará suas alterações não salvas.'
          : 'A nova proposta substituirá a revisão atual, incluindo as seleções e edições salvas.',
        confirmLabel: 'Regerar proposta',
        variant: 'warning'
      });
      if (!confirmed) return;
    }
    proposing = true;
    try {
      const updated = await api.proposeTailoring(application.id, selectedModel);
      focusChangedSincePlan = false;
      toast.success('Proposta pronta para revisão!');
      onProposeReady(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao gerar proposta');
    } finally {
      proposing = false;
    }
  }
</script>

{#snippet focusControl(requirement: FitRequirement)}
  <div
    role="radiogroup"
    aria-label={`Foco da proposta para ${requirement.text}`}
    class="border-border bg-muted/50 inline-flex shrink-0 rounded-lg border p-0.5"
  >
    {#each FOCUS_OPTIONS as option (option.value)}
      {@const active = requirement.focus === option.value}
      <button
        type="button"
        role="radio"
        aria-checked={active}
        title={option.hint}
        disabled={working}
        onclick={() => setFocus(requirement, option.value)}
        class={[
          'inline-flex min-h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition disabled:opacity-60',
          active
            ? option.value === 'highlight'
              ? 'bg-highlight text-highlight-foreground'
              : 'bg-foreground/[0.08] text-foreground'
            : 'text-muted-foreground hover:text-foreground'
        ]}
      >
        {#if option.value === 'highlight'}
          <Star class="size-3" aria-hidden="true" />
        {:else if option.value === 'ignore'}
          <EyeOff class="size-3" aria-hidden="true" />
        {/if}
        {option.label}
      </button>
    {/each}
  </div>
{/snippet}

{#snippet requirementGroups()}
  {#if fit}
    {#each groups as group (group.status)}
      {@const tone = FIT_STATUS[group.status]}
      <section aria-labelledby={`fit-${group.status}`} class="panel overflow-hidden">
        <header class="border-border border-b px-4 py-3 sm:px-5">
          <h2
            id={`fit-${group.status}`}
            class={['font-display flex items-center gap-2 text-sm font-bold', tone.text]}
          >
            <tone.icon class="size-4" aria-hidden="true" />
            {group.title}
            <span class="tabular-nums">({group.items.length})</span>
          </h2>
          <p class="text-muted-foreground mt-0.5 text-xs">{group.description}</p>
        </header>
        <ul class="divide-border divide-y">
          {#each group.items as requirement (requirement.id)}
            {@const evidence = resolveEvidence(requirement, evidenceIndex)}
            <li
              class={[
                'flex flex-col gap-3 px-4 py-4 sm:px-5 md:flex-row md:items-start md:justify-between',
                requirement.focus === 'ignore' && 'opacity-60'
              ]}
            >
              <div class="min-w-0 flex-1">
                <p class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span
                    class={[
                      'text-sm wrap-anywhere',
                      requirement.priority === 'required' ? 'font-semibold' : 'font-medium'
                    ]}
                  >
                    {requirement.text}
                  </span>
                  <span
                    class={[
                      'rounded-md px-1.5 py-0.5 text-xs font-medium',
                      requirement.priority === 'required'
                        ? 'bg-foreground/10 text-foreground'
                        : 'bg-muted text-muted-foreground'
                    ]}
                  >
                    {PRIORITY_LABEL[requirement.priority]}
                  </span>
                </p>
                {#if requirement.note}
                  <p class="text-muted-foreground mt-0.5 text-sm">{requirement.note}</p>
                {/if}
                {#if evidence.length}
                  <ul class="mt-2 space-y-1">
                    {#each evidence as ref (ref.id)}
                      <li class="border-success/40 border-l-2 pl-2.5 text-xs">
                        <span class="text-foreground font-medium">{ref.label}</span>
                        {#if ref.detail !== ref.label}
                          <span class="text-muted-foreground line-clamp-2">{ref.detail}</span>
                        {/if}
                      </li>
                    {/each}
                  </ul>
                {:else if requirement.status === 'missing' && requirement.focus !== 'ignore'}
                  <p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <button
                      type="button"
                      onclick={() => router.navigate('/profile')}
                      class="text-primary inline-flex min-h-6 items-center gap-1 text-xs font-semibold hover:underline"
                    >
                      <UserPen class="size-3.5" aria-hidden="true" />
                      Tenho essa experiência: adicionar ao perfil
                    </button>
                    {#if canAskQuestions}
                      <button
                        type="button"
                        onclick={() => (view = 'questions')}
                        class="text-primary inline-flex min-h-6 items-center gap-1 text-xs font-semibold hover:underline"
                      >
                        <MessageCircleQuestion class="size-3.5" aria-hidden="true" />
                        Responder perguntas da IA
                      </button>
                    {/if}
                  </p>
                {/if}
              </div>
              {#if canEditFocus}
                {@render focusControl(requirement)}
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/each}

    {#if fit.requirements.length || fit.reasoningContent}
      <div class="text-muted-foreground px-1 text-xs">
        <Collapsible.Root class="group/score">
          <Collapsible.Trigger
            class="flex min-h-8 w-fit cursor-pointer items-center gap-1.5 font-semibold"
          >
            <ChevronDown
              class="size-3.5 transition-transform group-data-[state=open]/score:rotate-180"
              aria-hidden="true"
            />
            Como a aderência é calculada
          </Collapsible.Trigger>
          <Collapsible.Content>
            <p class="pb-2">
              Requisitos obrigatórios têm peso 3 e desejáveis peso 1. Evidência parcial vale metade.
              Só contam evidências que existem no seu Perfil Mestre. O foco que você escolhe orienta
              a proposta, mas não altera a nota.
            </p>
          </Collapsible.Content>
        </Collapsible.Root>
        {#if fit.reasoningContent}
          <Collapsible.Root class="group/reasoning">
            <Collapsible.Trigger
              class="flex min-h-8 w-fit cursor-pointer items-center gap-1.5 font-semibold"
            >
              <BrainCircuit class="size-3.5" aria-hidden="true" />
              Raciocínio do modelo
              <ChevronDown
                class="size-3.5 transition-transform group-data-[state=open]/reasoning:rotate-180"
                aria-hidden="true"
              />
            </Collapsible.Trigger>
            <Collapsible.Content>
              <pre
                class="bg-muted mb-2 max-h-60 overflow-auto rounded-lg p-3 wrap-anywhere whitespace-pre-wrap">{fit.reasoningContent}</pre>
            </Collapsible.Content>
          </Collapsible.Root>
        {/if}
      </div>
    {/if}
  {/if}
{/snippet}

<div class="space-y-4" inert={working}>
  {#if !fit}
    <section class="panel p-8 text-center" aria-busy={assessing}>
      {#if assessing}
        <LoaderCircle class="text-primary mx-auto size-6 animate-spin" aria-hidden="true" />
        <h2 class="text-foreground mt-3 text-base font-semibold" role="status">
          Comparando a vaga com seu perfil…
        </h2>
        <p class="text-muted-foreground mx-auto mt-1 max-w-lg text-sm">
          A IA está verificando cada requisito e procurando os registros do seu Perfil Mestre que o
          comprovam. Isso leva alguns segundos.
        </p>
      {:else if blockedReason}
        <h2 class="text-foreground text-base font-semibold">Diagnóstico indisponível</h2>
        <p class="text-warning mx-auto mt-1 max-w-lg text-sm">{blockedReason}</p>
      {:else}
        <h2 class="text-foreground text-base font-semibold">
          Não foi possível gerar o diagnóstico
        </h2>
        <p class="text-muted-foreground mx-auto mt-1 max-w-lg text-sm" role="alert">
          {assessError ?? 'A comparação com o seu perfil não terminou.'}
        </p>
        <Button class="mt-4 rounded-xl" onclick={() => assess()}>
          <RefreshCw class="size-4" aria-hidden="true" />
          Tentar novamente
        </Button>
      {/if}
    </section>
  {:else}
    <section aria-labelledby="fit-summary-title" class="panel @container p-5 sm:p-6">
      <div class="grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div class="min-w-0 space-y-4">
          <div>
            <h2 id="fit-summary-title" class="font-display text-foreground text-lg font-bold">
              Como seu perfil atende a vaga
            </h2>
            {#if fit.strategySummary}
              <p
                class="text-foreground/85 mt-1.5 max-w-prose text-sm leading-relaxed wrap-anywhere"
              >
                <span class="text-foreground font-semibold">Estratégia:</span>
                {fit.strategySummary}
              </p>
            {/if}
          </div>
          {#if fit.requirements.length > 0}
            {@const total = fit.requirements.length}
            <div>
              <div
                class="bg-muted flex h-2.5 gap-0.5 overflow-hidden rounded-full"
                role="img"
                aria-label={`${counts.supported} comprovados, ${counts.partial} parciais e ${counts.missing} sem evidência`}
              >
                <span class="bg-success" style:width={`${(100 * counts.supported) / total}%`}
                ></span>
                <span class="bg-warning" style:width={`${(100 * counts.partial) / total}%`}></span>
                <span class="bg-danger/75" style:width={`${(100 * counts.missing) / total}%`}
                ></span>
              </div>
              <ul class="text-muted-foreground mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                {#each [{ key: 'supported', value: counts.supported, label: 'comprovados' }, { key: 'partial', value: counts.partial, label: 'parciais' }, { key: 'missing', value: counts.missing, label: 'lacunas' }] as const as item (item.key)}
                  {@const tone = FIT_STATUS[item.key]}
                  <li class="flex items-center gap-1.5">
                    <tone.icon class={['size-4', tone.text]} aria-hidden="true" />
                    <strong class="text-foreground tabular-nums">{item.value}</strong>
                    {item.label}
                  </li>
                {/each}
              </ul>
            </div>
          {/if}
        </div>

        {#if canAskQuestions}
          <div class="bg-accent/70 flex flex-col justify-between gap-3 rounded-lg p-4">
            <div>
              <p class="text-foreground flex items-center gap-2 text-sm font-semibold">
                <MessageCircleQuestion class="text-primary size-4" aria-hidden="true" />
                Fortaleça seu perfil
              </p>
              <p class="text-muted-foreground mt-1 text-xs leading-relaxed">
                {#if questions.length}
                  {answeredCount} de {questions.length}
                  {questions.length === 1 ? 'pergunta respondida' : 'perguntas respondidas'}. Cada
                  resposta adicionada ao perfil vira evidência real.
                {:else if weakCount}
                  {weakCount}
                  {weakCount === 1
                    ? 'requisito ainda não está totalmente comprovado'
                    : 'requisitos ainda não estão totalmente comprovados'}. A IA pergunta o que pode
                  virar evidência no seu perfil.
                {:else}
                  A IA pergunta o que pode dar escala e métricas aos seus bullets.
                {/if}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              class="w-fit rounded-lg"
              onclick={() => (view = 'questions')}
            >
              {questions.length ? 'Abrir perguntas' : 'Responder perguntas'}
              <ArrowRight class="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        {/if}
      </div>
    </section>

    {#if focusChangedSincePlan}
      <p class="bg-primary/[0.08] text-primary rounded-lg px-4 py-2.5 text-sm" role="status">
        O diagnóstico mudou depois da proposta atual. Regere a proposta para aplicá-lo à revisão.
      </p>
    {/if}
    {#if !canEditFocus}
      <p class="bg-muted/60 text-muted-foreground rounded-lg px-4 py-2.5 text-sm">
        Este diagnóstico veio de uma versão anterior. Reavalie a vaga para escolher o foco de cada
        requisito.
      </p>
    {/if}

    {#if canAskQuestions}
      <Tabs.Root
        value={view}
        onValueChange={(value) => (view = value as typeof view)}
        class="gap-4"
      >
        <Tabs.List
          variant="line"
          aria-label="Partes do diagnóstico"
          class="border-border h-auto w-full justify-start gap-4 rounded-none border-b p-0 group-data-horizontal/tabs:h-auto"
        >
          <Tabs.Trigger
            value="requirements"
            class="after:bg-primary data-active:text-foreground min-h-10 flex-none gap-1.5 rounded-none px-0.5 text-sm font-semibold group-data-horizontal/tabs:after:bottom-[-1px]"
          >
            <ListChecks class="size-4" aria-hidden="true" />
            Requisitos
            <span class="text-muted-foreground text-xs tabular-nums">{fit.requirements.length}</span
            >
          </Tabs.Trigger>
          <Tabs.Trigger
            value="questions"
            class="after:bg-primary data-active:text-foreground min-h-10 flex-none gap-1.5 rounded-none px-0.5 text-sm font-semibold group-data-horizontal/tabs:after:bottom-[-1px]"
          >
            <MessageCircleQuestion class="size-4" aria-hidden="true" />
            Perguntas
            {#if questions.length}
              <span class="text-muted-foreground text-xs tabular-nums"
                >{answeredCount}/{questions.length}</span
              >
            {/if}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="requirements" class="space-y-4 pt-1">
          {@render requirementGroups()}
        </Tabs.Content>
        <Tabs.Content value="questions" class="pt-1">
          <EvidenceQuestionsPanel
            {application}
            {profile}
            requirements={fit.requirements}
            {selectedModel}
            disabled={Boolean(blockedReason)}
            bind:busy={questionsBusy}
            {onUpdated}
          />
        </Tabs.Content>
      </Tabs.Root>
    {:else}
      {@render requirementGroups()}
    {/if}
  {/if}

  <StepActionBar>
    {#snippet start()}
      <ModelSelector
        value={selectedModel}
        disabled={working}
        onchange={onModelChange}
        ariaLabel="Modelo DeepSeek para diagnóstico e proposta"
        class="border-border bg-card text-foreground rounded-lg border px-2.5 py-1 text-xs font-medium"
      />
      {#if blockedReason}
        <span class="text-warning font-medium" role="status">{blockedReason}</span>
      {:else if assessedLabel}
        <span>Avaliado em {assessedLabel}</span>
      {/if}
    {/snippet}
    {#snippet end()}
      {#if fit}
        <Button
          variant="outline"
          class="rounded-lg"
          onclick={() => assess()}
          disabled={working || Boolean(blockedReason)}
          title="Compare de novo com o perfil atual (use depois de editar o Perfil Mestre)"
        >
          <RefreshCw class={['size-3.5', assessing && 'animate-spin']} aria-hidden="true" />
          {assessing ? 'Reavaliando…' : 'Reavaliar'}
        </Button>
      {/if}
      {#if hasPlan}
        <Button
          variant="outline"
          class="rounded-lg"
          onclick={propose}
          disabled={working || Boolean(blockedReason)}
        >
          {#if proposing}
            <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
            Regerando…
          {:else}
            Regerar proposta
          {/if}
        </Button>
        <Button size="lg" class="rounded-xl px-4" onclick={onGoToReview} disabled={working}>
          Ir para revisão
          <ArrowRight class="size-4" aria-hidden="true" />
        </Button>
      {:else if fit}
        <Button
          size="lg"
          class="rounded-xl px-4"
          onclick={propose}
          disabled={working || Boolean(blockedReason)}
          title={blockedReason ?? undefined}
        >
          {#if proposing}
            <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
            Gerando proposta…
          {:else}
            Gerar proposta com este foco
            <ArrowRight class="size-4" aria-hidden="true" />
          {/if}
        </Button>
      {/if}
    {/snippet}
  </StepActionBar>
</div>
