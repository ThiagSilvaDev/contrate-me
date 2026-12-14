<script lang="ts">
  import {
    ArrowLeft,
    BriefcaseBusiness,
    Building2,
    ExternalLink,
    FileText,
    ListChecks,
    MapPin
  } from '@lucide/svelte';
  import {
    fitMatchScore,
    type ApplicationDetail,
    type ApplicationTrackingStatus
  } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import ApplicationStatusMenu from '../ApplicationStatusMenu.svelte';
  import { countFit, resolveFit } from '../fit/fit-evidence.js';
  import { getMatchPresentation } from '../presentation.js';

  interface Props {
    application: ApplicationDetail | null;
    /** An existing application is still loading: hold the title instead of "Nova candidatura". */
    loading?: boolean;
    onBack: () => void;
    onTrack: (status: ApplicationTrackingStatus) => Promise<void>;
    onOpenJobDetails: () => void;
  }

  let { application, loading = false, onBack, onTrack, onOpenJobDetails }: Props = $props();

  const analysis = $derived(application?.jobAnalysis ?? null);
  const fit = $derived(resolveFit(application));
  // The live diagnosis wins over the score stored on the application summary.
  const score = $derived(fit ? fitMatchScore(fit) : (application?.matchScore ?? null));
  const match = $derived(score !== null ? getMatchPresentation(score) : null);
  const counts = $derived(countFit(fit?.requirements ?? []));
  const facts = $derived(
    [
      { icon: Building2, label: 'Empresa', value: analysis?.company || application?.companyName },
      { icon: BriefcaseBusiness, label: 'Senioridade', value: analysis?.seniority },
      { icon: MapPin, label: 'Local', value: analysis?.location }
    ].filter((fact): fact is typeof fact & { value: string } => Boolean(fact.value?.trim()))
  );
  const eligibility = $derived(analysis?.eligibility ?? []);
</script>

<!-- Two compact lines: the steps below need the screen more than the job title does. -->
<header class="flex flex-wrap items-start justify-between gap-x-6 gap-y-2.5">
  <div class="flex min-w-0 flex-1 basis-96 items-start gap-2">
    <Button
      variant="ghost"
      size="icon-sm"
      class="text-muted-foreground -ml-1.5 shrink-0 rounded-lg"
      onclick={onBack}
      aria-label="Voltar para Candidaturas"
      title="Voltar para Candidaturas"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
    </Button>
    <div class="min-w-0 flex-1">
      {#if loading}
        <Skeleton class="mt-0.5 h-6 w-2/3 rounded-md" />
        <Skeleton class="mt-2 h-4 w-1/3 rounded-md" />
      {:else}
        <h1
          class="font-display text-foreground line-clamp-2 text-lg leading-7 font-bold tracking-tight sm:text-xl"
          title={application?.jobTitle}
        >
          {application ? application.jobTitle : 'Nova candidatura'}
        </h1>
        {#if !application}
          <p class="text-muted-foreground mt-0.5 text-sm">
            Cole uma vaga: a IA extrai os requisitos, compara com o seu Perfil Mestre e propõe um
            currículo adaptado para você revisar.
          </p>
        {:else if facts.length || eligibility.length}
          <ul
            class="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs"
          >
            {#each facts as fact (fact.label)}
              <li class="flex min-w-0 items-center gap-1">
                <fact.icon class="size-3.5 shrink-0" aria-hidden="true" />
                <span class="sr-only">{fact.label}:</span>
                <span class="min-w-0 wrap-break-word">{fact.value}</span>
              </li>
            {/each}
            {#if eligibility.length}
              <!-- Conditions the user must meet stay one click away on every step. -->
              <li>
                <button
                  type="button"
                  onclick={onOpenJobDetails}
                  title={eligibility.join(' · ')}
                  class="bg-warning/10 text-warning hover:bg-warning/20 inline-flex min-h-6 items-center gap-1 rounded-md px-1.5 font-medium transition-colors"
                >
                  <ListChecks class="size-3.5" aria-hidden="true" />
                  {eligibility.length === 1
                    ? '1 condição para confirmar'
                    : `${eligibility.length} condições para confirmar`}
                </button>
              </li>
            {/if}
          </ul>
        {/if}
      {/if}
    </div>
  </div>

  {#if application}
    <div class="flex flex-wrap items-center gap-1.5 pl-8 sm:pl-0">
      {#if score !== null && match}
        <span
          class={[
            'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs',
            // The badge's border color has no border width here: only its tint shows.
            match.tone.badge
          ]}
          title={counts.required
            ? `${counts.requiredProven}/${counts.required} obrigatórios comprovados`
            : undefined}
        >
          <strong class={['font-display text-sm font-extrabold tabular-nums', match.tone.text]}
            >{score}%</strong
          >
          <span class={['font-semibold', match.tone.text]}>{match.label}</span>
          {#if counts.required}
            <span class="text-muted-foreground hidden md:inline">
              · {counts.requiredProven}/{counts.required} obrigatórios
            </span>
          {/if}
        </span>
      {/if}
      <div class="hover:bg-muted flex h-7 items-center rounded-md px-1.5 text-xs">
        <ApplicationStatusMenu item={application} {onTrack} />
      </div>
      {#if analysis}
        <Button variant="outline" size="sm" class="bg-card rounded-md" onclick={onOpenJobDetails}>
          <FileText class="size-3.5" aria-hidden="true" />
          <span class="hidden sm:inline">Detalhes da vaga</span>
          <span class="sm:hidden">Vaga</span>
        </Button>
      {/if}
      {#if application.jobUrl}
        <Button
          variant="ghost"
          size="icon-sm"
          class="rounded-lg"
          href={application.jobUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Abrir vaga original em nova aba"
          title="Abrir vaga original"
        >
          <ExternalLink class="size-3.5" aria-hidden="true" />
        </Button>
      {/if}
    </div>
  {/if}
</header>
