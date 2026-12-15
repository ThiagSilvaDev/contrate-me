<script lang="ts" module>
  /** Opens the résumé preview when it is not docked beside the steps. */
  export interface PreviewAction {
    label: string;
    /** Page estimate shown after the label, e.g. "~2 páginas". */
    detail: string | null;
    onClick: () => void;
  }
</script>

<script lang="ts">
  import { ArrowLeft, ExternalLink, FileText, ListChecks } from '@lucide/svelte';
  import type { ApplicationDetail, ApplicationTrackingStatus } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import ApplicationStatusMenu from '../ApplicationStatusMenu.svelte';

  interface Props {
    application: ApplicationDetail | null;
    /** An existing application is still loading: hold the title instead of "Nova candidatura". */
    loading?: boolean;
    onBack: () => void;
    onTrack: (status: ApplicationTrackingStatus) => Promise<void>;
    onOpenJobDetails: () => void;
    previewAction?: PreviewAction | null;
  }

  let {
    application,
    loading = false,
    onBack,
    onTrack,
    onOpenJobDetails,
    previewAction = null
  }: Props = $props();

  const analysis = $derived(application?.jobAnalysis ?? null);
  const facts = $derived(
    [analysis?.company || application?.companyName, analysis?.seniority, analysis?.location]
      .map((value) => value?.trim() ?? '')
      .filter(Boolean)
  );
  const eligibility = $derived(analysis?.eligibility ?? []);
</script>

{#snippet previewLink(action: PreviewAction)}
  <button
    type="button"
    onclick={action.onClick}
    class="text-foreground/80 hover:text-foreground inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
  >
    <FileText class="size-3.5" aria-hidden="true" />
    {action.label}
    {#if action.detail}
      <span class="text-muted-foreground font-normal tabular-nums">· {action.detail}</span>
    {/if}
  </button>
{/snippet}

<!--
  Two quiet lines: title + status, then job facts with text links. The match score is
  not repeated here because the stepper's Diagnóstico step already shows it.
-->
<header class="flex items-start gap-2">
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
      <div class="flex items-start justify-between gap-3">
        <h1
          class="font-display text-foreground line-clamp-2 min-w-0 text-lg leading-7 font-bold tracking-tight sm:text-xl"
          title={application?.jobTitle}
        >
          {application ? application.jobTitle : 'Nova candidatura'}
        </h1>
        {#if application}
          <div class="hover:bg-muted flex h-7 shrink-0 items-center rounded-md px-1.5 text-xs">
            <ApplicationStatusMenu item={application} {onTrack} />
          </div>
        {:else if previewAction}
          <!-- A new application has no links line: the preview link sits beside the title. -->
          <div class="mt-1 shrink-0 text-xs">{@render previewLink(previewAction)}</div>
        {/if}
      </div>

      {#if !application}
        <p class="text-muted-foreground mt-0.5 text-sm">
          Cole uma vaga: a IA extrai os requisitos, compara com o seu Perfil Mestre e propõe um
          currículo adaptado para você revisar.
        </p>
      {:else if facts.length || analysis || application.jobUrl || previewAction}
        <p class="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {#if facts.length}
            <span class="min-w-0 wrap-break-word">{facts.join(' · ')}</span>
          {/if}
          {#if eligibility.length}
            <!-- Conditions the user must meet stay one click away on every step. -->
            <button
              type="button"
              onclick={onOpenJobDetails}
              title={eligibility.join(' · ')}
              class="text-warning inline-flex items-center gap-1 font-medium hover:underline"
            >
              <ListChecks class="size-3.5" aria-hidden="true" />
              {eligibility.length === 1
                ? '1 condição para confirmar'
                : `${eligibility.length} condições para confirmar`}
            </button>
          {/if}
          {#if analysis}
            <button
              type="button"
              onclick={onOpenJobDetails}
              class="text-foreground/80 hover:text-foreground font-medium underline-offset-2 hover:underline"
            >
              Detalhes da vaga
            </button>
          {/if}
          {#if application.jobUrl}
            <a
              href={application.jobUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="text-foreground/80 hover:text-foreground inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
              title="Abrir vaga original em nova aba"
            >
              Vaga original
              <ExternalLink class="size-3" aria-hidden="true" />
            </a>
          {/if}
          {#if previewAction}
            {@render previewLink(previewAction)}
          {/if}
        </p>
      {/if}
    {/if}
  </div>
</header>
