<script lang="ts">
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import {
    ArrowRight,
    BrainCircuit,
    ChevronDown,
    LoaderCircle,
    RefreshCw,
    Star,
    EyeOff,
    UserPen
  } from '@lucide/svelte';
  import {
    fitMatchScore,
    type ApplicationDetail,
    type ModelChoice,
    type FitRequirement,
    type FullProfile,
    type RequirementFocus
  } from '@contrate-me/shared';
  import ModelSelector from '../../../components/ui/ModelSelector.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { api } from '../../../lib/api/index.js';
  import { confirmDialog } from '../../../lib/confirm.svelte.js';
  import { router } from '../../../lib/router.svelte.js';
  import { toast } from '../../../lib/toast.svelte.js';
  import { getMatchPresentation } from '../presentation.js';
  import {
    buildEvidenceIndex,
    countFit,
    resolveEvidence,
    resolveFit,
    sortRequirements
  } from './fit-evidence.js';
  import { FIT_STATUS, FOCUS_OPTIONS, PRIORITY_LABEL } from './fit-presentation.js';
  import EvidenceQuestionsPanel from './EvidenceQuestionsPanel.svelte';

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
  // Focus edited after the current proposal was made: the review does not reflect it yet.
  let focusChangedSincePlan = $state(false);

  const fit = $derived(resolveFit(application));
  // Diagnoses copied from legacy plans have synthetic ids the API cannot update.
  const canEditFocus = $derived(Boolean(application.fitAssessment));
  const score = $derived(fit ? fitMatchScore(fit) : null);
  const counts = $derived(countFit(fit?.requirements ?? []));
  const evidenceIndex = $derived(buildEvidenceIndex(profile));
  const hasPlan = $derived(Boolean(application.tailoringPlan));
  const working = $derived(assessing || proposing || savingFocusId !== null || questionsBusy);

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
              ? 'bg-highlight text-highlight-foreground shadow-xs'
              : 'bg-card text-foreground shadow-xs'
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

<div class="space-y-4 pb-24" inert={working}>
  {#if !fit}
    <section class="border-border bg-card rounded-2xl border p-6 text-center" aria-busy={assessing}>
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
    {@const summaryMatch = score !== null ? getMatchPresentation(score) : null}
    <section
      aria-label="Resumo do diagnóstico"
      class={[
        '@container overflow-hidden rounded-2xl border shadow-xs',
        summaryMatch ? summaryMatch.tone.surface : 'border-border bg-card'
      ]}
    >
      <div class="grid gap-4 p-4 sm:p-5 @2xl:grid-cols-[14rem_minmax(0,1fr)]">
        <div>
          <h2 class="text-muted-foreground text-xs font-semibold">Aderência ao seu perfil</h2>
          {#if score !== null && summaryMatch}
            <p
              class={[
                'font-display mt-1.5 text-4xl leading-none font-extrabold tracking-tight tabular-nums',
                summaryMatch.tone.text
              ]}
            >
              {score}%
            </p>
            <p class={['mt-1 text-sm font-semibold', summaryMatch.tone.text]}>
              {summaryMatch.label}
            </p>
          {:else}
            <p class="mt-1 text-sm font-semibold">Sem requisitos avaliáveis</p>
          {/if}
          {#if counts.required > 0}
            <p class="text-muted-foreground mt-1 text-xs">
              {counts.requiredProven} de {counts.required}
              {counts.required === 1 ? 'obrigatório comprovado' : 'obrigatórios comprovados'}
            </p>
          {/if}
        </div>

        <div class="min-w-0 space-y-3">
          {#if fit.requirements.length > 0}
            {@const total = fit.requirements.length}
            <div>
              <div
                class="bg-card/80 ring-border/70 flex h-2.5 overflow-hidden rounded-full ring-1"
                role="img"
                aria-label={`${counts.supported} comprovados, ${counts.partial} parciais e ${counts.missing} sem evidência`}
              >
                <span class="bg-success" style:width={`${(100 * counts.supported) / total}%`}
                ></span>
                <span class="bg-warning" style:width={`${(100 * counts.partial) / total}%`}></span>
                <span class="bg-danger/75" style:width={`${(100 * counts.missing) / total}%`}
                ></span>
              </div>
              <p class="text-muted-foreground mt-2 flex flex-wrap gap-x-4 text-xs">
                <span><strong class="text-success">{counts.supported}</strong> comprovados</span>
                <span><strong class="text-warning">{counts.partial}</strong> parciais</span>
                <span><strong class="text-danger">{counts.missing}</strong> lacunas</span>
              </p>
            </div>
          {/if}
          {#if fit.strategySummary}
            <div>
              <h3 class="text-foreground text-xs font-semibold">O que o currículo deve destacar</h3>
              <p class="text-foreground/90 mt-0.5 text-sm leading-relaxed wrap-anywhere">
                {fit.strategySummary}
              </p>
            </div>
          {/if}
        </div>
      </div>
    </section>

    {#if focusChangedSincePlan}
      <p
        class="border-primary/25 bg-primary/10 text-primary rounded-xl border px-4 py-2.5 text-sm"
        role="status"
      >
        O diagnóstico mudou depois da proposta atual. Regere a proposta para aplicá-lo à revisão.
      </p>
    {/if}
    {#if !canEditFocus}
      <p
        class="border-border bg-muted/50 text-muted-foreground rounded-xl border px-4 py-2.5 text-sm"
      >
        Este diagnóstico veio de uma versão anterior. Reavalie a vaga para escolher o foco de cada
        requisito.
      </p>
    {/if}

    {#each groups as group (group.status)}
      {@const tone = FIT_STATUS[group.status]}
      <section
        aria-labelledby={`fit-${group.status}`}
        class={[
          'border-border bg-card overflow-hidden rounded-2xl border border-l-4 shadow-xs',
          tone.accentBorder
        ]}
      >
        <header class={['border-border border-b px-4 py-3 sm:px-5', tone.headerSurface]}>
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
                'flex flex-col gap-3 px-4 py-3 sm:px-5 md:flex-row md:items-start md:justify-between',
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
                      'rounded px-1.5 py-0.5 text-[11px] font-medium',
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
                  <button
                    type="button"
                    onclick={() => router.navigate('/profile')}
                    class="text-primary mt-1.5 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                  >
                    <UserPen class="size-3.5" aria-hidden="true" />
                    Tenho essa experiência: adicionar ao perfil
                  </button>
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

    {#if canEditFocus && fit.requirements.length}
      <EvidenceQuestionsPanel
        {application}
        {profile}
        requirements={fit.requirements}
        {selectedModel}
        disabled={Boolean(blockedReason)}
        bind:busy={questionsBusy}
        {onUpdated}
      />
    {/if}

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

  <div
    class="border-border bg-card/95 sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-lg backdrop-blur sm:px-5"
  >
    <div class="flex min-w-0 flex-wrap items-center gap-2">
      <ModelSelector
        value={selectedModel}
        disabled={working}
        onchange={onModelChange}
        ariaLabel="Modelo DeepSeek para diagnóstico e proposta"
        class="border-border bg-card text-foreground rounded-lg border px-2.5 py-1 text-xs font-medium"
      />
      {#if assessedLabel}
        <span class="text-muted-foreground text-xs">Avaliado em {assessedLabel}</span>
      {/if}
      {#if blockedReason}
        <span class="text-warning text-xs font-medium" role="status">{blockedReason}</span>
      {/if}
    </div>
    <div class="flex flex-wrap items-center gap-2">
      {#if fit}
        <Button
          variant="outline"
          size="sm"
          class="rounded-xl"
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
          size="sm"
          class="rounded-xl"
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
        <Button class="rounded-xl px-5" onclick={onGoToReview} disabled={working}>
          Ir para revisão
          <ArrowRight class="size-4" aria-hidden="true" />
        </Button>
      {:else if fit}
        <Button
          class="rounded-xl px-5"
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
    </div>
  </div>
</div>
