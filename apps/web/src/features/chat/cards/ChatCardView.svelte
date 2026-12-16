<script lang="ts">
  import {
    AlertCircle,
    Briefcase,
    Download,
    FileText,
    Gauge,
    PanelRight,
    RotateCcw
  } from '@lucide/svelte';
  import type { ApplicationDetail, ChatAnswer, ChatCard, FullProfile } from '@contrate-me/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import { api } from '../../../lib/api/index.js';
  import type { SideTab } from '../ChatSidePanel.svelte';
  import { answeredQuestionIds, documentsStale } from '../chat-model.js';
  import ChangesCard from './ChangesCard.svelte';
  import EditSuggestionCard from './EditSuggestionCard.svelte';
  import ProfileSuggestionCard from './ProfileSuggestionCard.svelte';
  import QuestionsCard from './QuestionsCard.svelte';

  interface Props {
    card: ChatCard;
    application: ApplicationDetail | null;
    profile: FullProfile | null;
    busy: boolean;
    /** Only the last error offers a retry. */
    canRetry: boolean;
    /** This card's questions take answers now. */
    questionsOpen: boolean;
    answerDrafts: Record<string, string>;
    /** The newest documents card, the only one that offers to generate again. */
    isLatestDocuments: boolean;
    onUndo: (checkpointId: string) => void;
    onRetry: () => void;
    onAnswerDraft: (questionId: string, text: string) => void;
    onSubmitAnswers: (answers: ChatAnswer[]) => void;
    onApplyEdit: (card: Extract<ChatCard, { kind: 'edit_suggestion' }>) => void;
    isApplied: (instruction: string) => boolean;
    onOpenPanel: (tab: SideTab) => void;
    onShowChanges: (itemIds: string[]) => void;
    onGenerate: () => void;
    onProfileAdded: (application: ApplicationDetail, profile: FullProfile) => void;
  }

  let {
    card,
    application,
    profile,
    busy,
    canRetry,
    questionsOpen,
    answerDrafts,
    isLatestDocuments,
    onUndo,
    onRetry,
    onAnswerDraft,
    onSubmitAnswers,
    onApplyEdit,
    isApplied,
    onOpenPanel,
    onShowChanges,
    onGenerate,
    onProfileAdded
  }: Props = $props();

  const stale = $derived(isLatestDocuments && documentsStale(application));
</script>

{#if card.kind === 'job'}
  <div class="border-border bg-card space-y-2 rounded-2xl border p-4 text-sm" data-chat-card="job">
    <div class="flex items-start gap-2">
      <Briefcase class="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div class="min-w-0">
        <p class="text-foreground font-medium">{card.analysis.title || 'Vaga'}</p>
        <p class="text-muted-foreground text-xs">
          {[card.analysis.company, card.analysis.seniority, card.analysis.location]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <Button
        size="sm"
        variant="ghost"
        class="text-muted-foreground ml-auto h-7 shrink-0 gap-1 px-2 text-xs"
        onclick={() => onOpenPanel('job')}
      >
        <PanelRight class="size-3.5" aria-hidden="true" />
        Ver análise
      </Button>
    </div>
    {#if card.analysis.mustHaveRequirements.length}
      <div class="flex flex-wrap gap-1">
        {#each card.analysis.mustHaveRequirements.slice(0, 10) as requirement, index (index)}
          <Badge variant="secondary" class="text-[11px] font-normal">{requirement.text}</Badge>
        {/each}
        {#if card.analysis.mustHaveRequirements.length > 10}
          <Badge variant="outline" class="text-[11px] font-normal">
            +{card.analysis.mustHaveRequirements.length - 10}
          </Badge>
        {/if}
      </div>
    {/if}
  </div>
{:else if card.kind === 'fit'}
  {@const requirements = card.fit.requirements}
  {@const count = (status: string) => requirements.filter((item) => item.status === status).length}
  <div
    class="border-border bg-card flex items-center gap-3 rounded-2xl border p-4 text-sm"
    data-chat-card="fit"
  >
    <Gauge class="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
    <div class="min-w-0 flex-1">
      <p class="text-foreground font-medium">
        {Math.round(card.fit.matchScore)}% de compatibilidade
      </p>
      <p class="text-muted-foreground text-xs">
        {count('supported')} comprovado(s) · {count('partial')} parcial(is) · {count('missing')} sem
        evidência
      </p>
    </div>
    <Button
      size="sm"
      variant="ghost"
      class="text-muted-foreground h-7 shrink-0 gap-1 px-2 text-xs"
      onclick={() => onOpenPanel('job')}
    >
      <PanelRight class="size-3.5" aria-hidden="true" />
      Ver requisitos
    </Button>
  </div>
{:else if card.kind === 'questions'}
  <QuestionsCard
    {card}
    answered={answeredQuestionIds(card, application)}
    open={questionsOpen}
    hasDraft={Boolean(application?.tailoringPlan)}
    {busy}
    drafts={answerDrafts}
    onDraft={onAnswerDraft}
    onSubmit={onSubmitAnswers}
  />
{:else if card.kind === 'edit_suggestion'}
  <EditSuggestionCard {card} {busy} applied={isApplied(card.instruction)} onApply={onApplyEdit} />
{:else if card.kind === 'changes'}
  <ChangesCard {card} {busy} {onUndo} onShow={onShowChanges} />
{:else if card.kind === 'profile_suggestion'}
  {#if application && profile}
    <ProfileSuggestionCard {card} {application} {profile} onAdded={onProfileAdded} />
  {/if}
{:else if card.kind === 'documents'}
  <div
    class="border-border bg-card space-y-2 rounded-2xl border p-4 text-sm"
    data-chat-card="documents"
  >
    <div class="flex items-center gap-2">
      <FileText class="text-muted-foreground size-4" aria-hidden="true" />
      <p class="text-foreground flex-1 font-medium">
        Currículo gerado{card.pageCount ? ` · ${card.pageCount} página(s)` : ''}
      </p>
    </div>
    {#if application}
      <div class="flex flex-wrap gap-2">
        {#if card.hasDocx}
          <a
            class={buttonVariants({ size: 'sm', variant: 'outline' })}
            href={api.getDocxDownloadUrl(application.id)}
            download
          >
            <Download class="size-3.5" aria-hidden="true" /> Word
          </a>
        {/if}
        {#if card.hasPdf}
          <a
            class={buttonVariants({ size: 'sm', variant: 'outline' })}
            href={api.getPdfDownloadUrl(application.id)}
            download
          >
            <Download class="size-3.5" aria-hidden="true" /> PDF
          </a>
        {/if}
      </div>
    {/if}
    {#if card.pdfExportError}
      <p class="text-warning text-xs">{card.pdfExportError}</p>
    {/if}
    {#if stale}
      <div class="border-warning/30 bg-warning/5 flex items-center gap-2 rounded-lg border p-2">
        <p class="text-foreground flex-1 text-xs">
          O currículo mudou depois desta geração. Os arquivos estão desatualizados.
        </p>
        <Button
          size="sm"
          variant="outline"
          class="h-7 text-xs"
          disabled={busy}
          onclick={onGenerate}
        >
          <RotateCcw class="size-3.5" aria-hidden="true" />
          Gerar de novo
        </Button>
      </div>
    {/if}
  </div>
{:else if card.kind === 'restore'}
  <p
    class="text-muted-foreground flex items-center justify-center gap-1.5 text-xs"
    data-chat-card="restore"
  >
    <RotateCcw class="size-3.5" aria-hidden="true" />
    Voltou para “{card.label}”
  </p>
{:else if card.kind === 'error'}
  <div
    role="alert"
    class="border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-2xl border p-4 text-sm"
    data-chat-card="error"
  >
    <AlertCircle class="text-destructive mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <div class="min-w-0 flex-1 space-y-2">
      <p class="text-foreground">{card.message}</p>
      <p class="text-muted-foreground text-xs">Nada foi alterado no currículo.</p>
    </div>
    {#if card.retryable && canRetry}
      <Button size="sm" variant="outline" disabled={busy} onclick={onRetry}>Tentar de novo</Button>
    {/if}
  </div>
{/if}
