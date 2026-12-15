<script lang="ts">
  import {
    AlertCircle,
    Briefcase,
    Download,
    FileText,
    Gauge,
    MessageCircleQuestion,
    RotateCcw
  } from '@lucide/svelte';
  import type { ApplicationDetail, ChatCard, FullProfile } from '@contrate-me/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import { api } from '../../../lib/api/index.js';
  import ChangesCard from './ChangesCard.svelte';
  import ProfileSuggestionCard from './ProfileSuggestionCard.svelte';

  interface Props {
    card: ChatCard;
    application: ApplicationDetail | null;
    profile: FullProfile | null;
    busy: boolean;
    /** Only the last error offers a retry. */
    canRetry: boolean;
    /** Only open questions of the current step offer "pode seguir". */
    canProceed: boolean;
    onUndo: (checkpointId: string) => void;
    onRetry: () => void;
    onProceed: () => void;
    onProfileAdded: (application: ApplicationDetail, profile: FullProfile) => void;
  }

  let {
    card,
    application,
    profile,
    busy,
    canRetry,
    canProceed,
    onUndo,
    onRetry,
    onProceed,
    onProfileAdded
  }: Props = $props();

  const answered = $derived(
    new Set(
      application?.evidenceQuestions?.questions
        .filter(({ answer }) => answer.trim())
        .map(({ id }) => id) ?? []
    )
  );
</script>

{#if card.kind === 'job'}
  <div class="border-border bg-card space-y-2 rounded-xl border p-3 text-sm" data-chat-card="job">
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
    class="border-border bg-card flex items-center gap-3 rounded-xl border p-3 text-sm"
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
  </div>
{:else if card.kind === 'questions'}
  <div
    class="border-border bg-card space-y-2 rounded-xl border p-3 text-sm"
    data-chat-card="questions"
  >
    <ol class="space-y-2">
      {#each card.questions as question, index (question.id)}
        <li class="flex gap-2">
          <span
            class={[
              'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium',
              answered.has(question.id)
                ? 'bg-success/15 text-success'
                : 'bg-muted text-muted-foreground'
            ]}
          >
            {index + 1}
          </span>
          <div class="min-w-0">
            <p class="text-foreground">{question.question}</p>
            {#if question.why}
              <p class="text-muted-foreground text-xs">{question.why}</p>
            {/if}
          </div>
        </li>
      {/each}
    </ol>
    {#if canProceed}
      <div class="flex items-center gap-2 pt-1">
        <MessageCircleQuestion class="text-muted-foreground size-4" aria-hidden="true" />
        <p class="text-muted-foreground flex-1 text-xs">Responda no chat, ou siga sem responder.</p>
        <Button size="sm" variant="outline" disabled={busy} onclick={onProceed}>Pode seguir</Button>
      </div>
    {/if}
  </div>
{:else if card.kind === 'changes'}
  <ChangesCard {card} {busy} {onUndo} />
{:else if card.kind === 'profile_suggestion'}
  {#if application && profile}
    <ProfileSuggestionCard {card} {application} {profile} onAdded={onProfileAdded} />
  {/if}
{:else if card.kind === 'documents'}
  <div
    class="border-border bg-card space-y-2 rounded-xl border p-3 text-sm"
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
    class="border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-xl border p-3 text-sm"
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
