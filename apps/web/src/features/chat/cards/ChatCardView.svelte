<script lang="ts">
  import { AlertCircle, Download } from '@lucide/svelte';
  import type { ApplicationDetail, ChatAnswer, ChatCard, FullProfile } from '@vitfolio/shared';
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import { api } from '../../../lib/api/index.js';
  import { router } from '../../../lib/router.svelte.js';
  import { describeTurnAlert } from '../state/turn-alerts.js';
  import type { SideTab } from '../panel/ChatSidePanel.svelte';
  import { documentsStale, plural, storedAnswers } from '../state/chat-model.js';
  import ChangesCard from './ChangesCard.svelte';
  import EditSuggestionCard from './EditSuggestionCard.svelte';
  import ProfileSuggestionCard from './ProfileSuggestionCard.svelte';
  import QuestionsCard from './QuestionsCard.svelte';

  interface Props {
    card: ChatCard;
    application: ApplicationDetail | null;
    profile: FullProfile | null;
    busy: boolean;
    /** Only the last message offers a retry. */
    canRetry: boolean;
    /** This card's questions take answers now. */
    questionsOpen: boolean;
    answerDrafts: Record<string, string>;
    /** The newest documents card, the only one that offers to generate again. */
    isLatestDocuments: boolean;
    /** Positions of this card's changes already undone. */
    undone: ReadonlySet<number>;
    onUndo: (changeIndexes?: number[]) => void;
    onRetry: () => void;
    onAnswerDraft: (questionId: string, text: string) => void;
    onSubmitAnswers: (answers: ChatAnswer[]) => void;
    onApplyEdit: (card: Extract<ChatCard, { kind: 'edit_suggestion' }>) => void;
    isApplied: (instruction: string) => boolean;
    onOpenPanel: (tab: SideTab) => void;
    onShowChanges: (itemIds: string[]) => void;
    onGenerate: () => void;
    onDownload: () => void;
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
    undone,
    onUndo,
    onRetry,
    onAnswerDraft,
    onSubmitAnswers,
    onApplyEdit,
    isApplied,
    onOpenPanel,
    onShowChanges,
    onGenerate,
    onDownload,
    onProfileAdded
  }: Props = $props();

  const REQUIREMENT_COUNT = 6;
  const stale = $derived(isLatestDocuments && documentsStale(application));
</script>

{#if card.kind === 'job'}
  {@const required = card.analysis.mustHaveRequirements}
  <div
    class="border-border bg-card flex items-start gap-3 rounded-xl border py-3 pr-2 pl-4 text-sm"
    data-chat-card="job"
  >
    <div class="min-w-0 flex-1 space-y-1 py-0.5">
      <p class="text-foreground font-medium">{card.analysis.title || 'Vaga'}</p>
      <p class="text-muted-foreground text-xs">
        {[card.analysis.company, card.analysis.seniority, card.analysis.location]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {#if required.length}
        <p class="text-muted-foreground text-[13px]">
          <span class="text-foreground">Obrigatório:</span>
          {required
            .slice(0, REQUIREMENT_COUNT)
            .map(({ text }) => text)
            .join(', ')}{required.length > REQUIREMENT_COUNT
            ? ` e mais ${required.length - REQUIREMENT_COUNT}`
            : ''}
        </p>
      {/if}
    </div>
    <Button
      size="sm"
      variant="ghost"
      class="text-muted-foreground shrink-0 text-xs"
      onclick={() => onOpenPanel('job')}
    >
      Ver vaga
    </Button>
  </div>
{:else if card.kind === 'fit'}
  {@const requirements = card.fit.requirements}
  {@const count = (status: string) => requirements.filter((item) => item.status === status).length}
  <div
    class="border-border bg-card flex items-center gap-4 rounded-xl border py-3 pr-2 pl-4 text-sm"
    data-chat-card="fit"
  >
    <p class="text-foreground shrink-0 text-2xl font-semibold tracking-tight tabular-nums">
      {Math.round(card.fit.matchScore)}%
    </p>
    <div class="min-w-0 flex-1">
      <p class="text-foreground font-medium">de aderência</p>
      <p class="text-muted-foreground text-xs">
        {plural(count('supported'), 'comprovado', 'comprovados')}, {plural(
          count('partial'),
          'parcial',
          'parciais'
        )}, {count('missing')} sem evidência
      </p>
    </div>
    <Button
      size="sm"
      variant="ghost"
      class="text-muted-foreground shrink-0 text-xs"
      onclick={() => onOpenPanel('job')}
    >
      Ver requisitos
    </Button>
  </div>
{:else if card.kind === 'questions'}
  <QuestionsCard
    {card}
    answered={storedAnswers(card, application)}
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
  <ChangesCard {card} {busy} {undone} {onUndo} onShow={onShowChanges} />
{:else if card.kind === 'profile_suggestion'}
  {#if application && profile}
    <ProfileSuggestionCard {card} {application} {profile} onAdded={onProfileAdded} />
  {/if}
{:else if card.kind === 'documents'}
  <div
    class="border-border bg-card space-y-3 rounded-xl border px-4 py-3 text-sm"
    data-chat-card="documents"
  >
    <div class="flex flex-wrap items-center gap-2">
      <p class="text-foreground min-w-40 flex-1 font-medium">
        Currículo gerado
        {#if card.pageCount}
          <span class="text-muted-foreground font-normal">
            {plural(card.pageCount, 'página', 'páginas')}
          </span>
        {/if}
      </p>
      {#if application && card.hasDocx}
        <a
          data-slot="button"
          class={buttonVariants({ size: 'sm', variant: 'outline' })}
          href={api.getDocxDownloadUrl(application.id)}
          download
          onclick={onDownload}
        >
          <Download class="size-3.5" aria-hidden="true" /> Word
        </a>
      {/if}
      {#if application && card.hasPdf}
        <a
          data-slot="button"
          class={buttonVariants({ size: 'sm', variant: 'outline' })}
          href={api.getPdfDownloadUrl(application.id)}
          download
          onclick={onDownload}
        >
          <Download class="size-3.5" aria-hidden="true" /> PDF
        </a>
      {/if}
      {#if isLatestDocuments && !stale}
        <!-- For a change in the Master Profile, which the files do not follow. -->
        <Button
          size="sm"
          variant="ghost"
          class="text-muted-foreground"
          disabled={busy}
          onclick={onGenerate}
        >
          Gerar de novo
        </Button>
      {/if}
    </div>
    {#if card.pdfExportError}
      <p class="text-warning text-xs">{card.pdfExportError}</p>
    {/if}
    {#if stale}
      <div class="border-border flex flex-wrap items-center gap-2 border-t pt-3">
        <p class="text-warning min-w-40 flex-1 text-[13px]">
          O currículo mudou depois destes arquivos.
        </p>
        <Button size="sm" variant="outline" disabled={busy} onclick={onGenerate}>
          Gerar de novo
        </Button>
      </div>
    {/if}
  </div>
{:else if card.kind === 'error'}
  {@const alert = describeTurnAlert({
    message: card.message,
    code: card.code,
    retryable: card.retryable
  })}
  <div
    role={canRetry || alert.settingsLink ? 'alert' : undefined}
    class="border-border bg-card flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm"
    data-chat-card="error"
  >
    <AlertCircle class="text-danger mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <div class="min-w-0 flex-1 space-y-1">
      <p class="text-foreground">{alert.message}</p>
      {#if application?.tailoringPlan}
        <p class="text-muted-foreground text-xs">O currículo continua como estava.</p>
      {/if}
    </div>
    {#if alert.settingsLink}
      <Button
        size="sm"
        variant="outline"
        onclick={() => void router.navigate(alert.settingsLink!.href)}
      >
        {alert.settingsLink.label}
      </Button>
    {:else if alert.retryable && canRetry}
      <Button size="sm" variant="outline" disabled={busy} onclick={onRetry}>Tentar de novo</Button>
    {/if}
  </div>
{/if}
<!-- `restore` and `undo` only carry data: the message's own text already says it. -->
