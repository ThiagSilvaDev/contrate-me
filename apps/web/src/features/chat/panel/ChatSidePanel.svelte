<script lang="ts" module>
  export type SideTab = 'resume' | 'job' | 'history';
</script>

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type {
    ApplicationDetail,
    ApplicationSource,
    ChatCheckpoint,
    ChatCommand,
    ChatIntent,
    DensityPreset,
    ChatManualItemsInput,
    FullProfile,
    RequirementFocus,
    ResumeSectionKey
  } from '@vitfolio/shared';
  import { Download, ListChecks } from '@lucide/svelte';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import { ScrollArea } from '$lib/components/ui/scroll-area/index.js';
  import * as ToggleGroup from '$lib/components/ui/toggle-group/index.js';
  import * as Tabs from '$lib/components/ui/tabs/index.js';
  import { cn } from '$lib/utils.js';
  import EditJobDialog from '../dialogs/EditJobDialog.svelte';
  import JobAnalysisDetails from './JobAnalysisDetails.svelte';
  import PlanItemsDialog from '../dialogs/PlanItemsDialog.svelte';
  import PassagePopover from './PassagePopover.svelte';
  import VersionCompareDialog from '../dialogs/VersionCompareDialog.svelte';
  import ResumePreviewPanel from '../../applications/preview/ResumePreviewPanel.svelte';
  import { api } from '../../../lib/api/index.js';
  import { documentsStale, pluralChanges } from '../state/chat-model.js';
  import { resumeView } from '../dialogs/export-check.js';
  import { buildPreviewMarks, type PreviewItem } from './preview-marks.js';
  import { revealPreviewItems } from './preview-reveal.js';
  import { formatVersionTime, ORIGIN_LABEL } from '../dialogs/version-compare.js';

  interface Props {
    application: ApplicationDetail | null;
    profile: FullProfile;
    checkpoints: ChatCheckpoint[];
    changedItemIds: ReadonlySet<string>;
    selectedItem: PreviewItem | null;
    /** Items to scroll to and flash once the preview is on screen. */
    revealItemIds: string[] | null;
    /** The request was handled; `found` is false when no item is on the page. */
    onRevealed: (found: boolean) => void;
    tab: SideTab;
    running: boolean;
    defaultSectionOrder: ResumeSectionKey[];
    inSheet?: boolean;
    onTabChange: (tab: SideTab) => void;
    onSelectItem: (item: PreviewItem | null) => void;
    /** Why the AI cannot run; null when it can. */
    blockedReason: string | null;
    /** Text typed about the selected passage. */
    passageDrafts: Record<ChatIntent, string>;
    onPassageDraft: (item: PreviewItem, intent: ChatIntent, text: string) => void;
    /** Sends a change or a question about a passage. */
    onAsk: (item: PreviewItem, intent: ChatIntent, text: string) => void;
    onCommand: (command: ChatCommand) => void;
    onEdit: (item: PreviewItem) => void;
    /** Replaces the job text and redoes its analysis and the diagnosis. */
    onReanalyze: (jobText: string) => void;
    onRestore: (checkpoint: ChatCheckpoint) => void;
    /** Shows, hides or moves items by hand. */
    onItems: (input: ChatManualItemsInput) => void;
    onGenerate: () => void;
    onDownload: () => void;
    onFocus: (requirementId: string, focus: RequirementFocus) => void;
    prioritiesPending: boolean;
    onApplyPriorities: () => void;
    onDeclare: (requirementId: string, answer: string) => void;
    /** Where the job was found; null clears it. */
    onSource: (source: ApplicationSource | null) => Promise<void>;
    class?: string;
  }

  let {
    application,
    profile,
    checkpoints,
    changedItemIds,
    selectedItem,
    revealItemIds,
    onRevealed,
    tab,
    running,
    defaultSectionOrder,
    inSheet = false,
    onTabChange,
    onSelectItem,
    blockedReason,
    passageDrafts,
    onPassageDraft,
    onAsk,
    onCommand,
    onEdit,
    onReanalyze,
    onRestore,
    onItems,
    onGenerate,
    onDownload,
    onFocus,
    prioritiesPending,
    onApplyPriorities,
    onDeclare,
    onSource,
    class: className
  }: Props = $props();

  let resumeTab = $state<HTMLElement | null>(null);
  /** The application whose generated PDF is open, so another one starts on the live preview. */
  let pdfOpenFor = $state<string | null>(null);
  const showPdf = $derived(Boolean(application?.hasPdf) && pdfOpenFor === application?.id);
  const passage = $derived.by(() => {
    if (!selectedItem || tab !== 'resume' || showPdf) return null;
    const id = CSS.escape(selectedItem.itemId);
    const anchor = resumeTab?.querySelector<HTMLElement>(`[data-preview-item="${id}"]`);
    return anchor ? { item: selectedItem, anchor } : null;
  });

  $effect(() => {
    const itemIds = revealItemIds;
    const root = resumeTab;
    if (!itemIds || !root || tab !== 'resume') return;
    // Passages can only be marked on the live preview; leaving the PDF runs this again.
    if (showPdf) {
      pdfOpenFor = null;
      return;
    }
    let current = true;
    void tick().then(() => {
      if (current) untrack(() => onRevealed(revealPreviewItems(root, itemIds)));
    });
    return () => (current = false);
  });

  const plan = $derived(application?.tailoringPlan ?? null);
  const resume = $derived(resumeView(application, profile, defaultSectionOrder));
  const marks = $derived(plan ? buildPreviewMarks(profile, plan, changedItemIds) : undefined);
  const density = $derived<DensityPreset>(application?.densityPreset ?? 'normal');
  const stale = $derived(documentsStale(application));
  const hasDocuments = $derived(Boolean(application?.hasDocx || application?.hasPdf));
  // Newest first: the timeline reads like a history.
  const timeline = $derived([...checkpoints].reverse());
  const currentCheckpointId = $derived(checkpoints.at(-1)?.id ?? null);

  let itemsOpen = $state(false);
  let editJobOpen = $state(false);
  let compareOpen = $state(false);
  /** The version chosen to compare; kept while the dialog closes. */
  let compareFrom = $state('');
</script>

{#snippet resumeToolbar()}
  {#if !hasDocuments}
    <p class="text-foreground text-sm font-medium">
      {plan ? 'Prévia' : 'Seu Perfil mestre, ainda sem adaptação'}
    </p>
  {/if}
  {#if application?.hasPdf}
    <!-- Phones have no room for it, nor do their browsers show a PDF inside a page. -->
    <ToggleGroup.Root
      type="single"
      size="sm"
      variant="outline"
      spacing={0}
      class="hidden @md:flex"
      aria-label="Como ver o currículo"
      bind:value={
        () => (showPdf ? 'pdf' : 'live'),
        (value) => {
          // Empty when the current option is clicked again, which keeps it.
          if (!value || !application) return;
          onSelectItem(null);
          pdfOpenFor = value === 'pdf' ? application.id : null;
        }
      }
    >
      <ToggleGroup.Item value="live" class="h-7 px-2 text-xs">Prévia</ToggleGroup.Item>
      <ToggleGroup.Item value="pdf" class="h-7 px-2 text-xs">PDF</ToggleGroup.Item>
    </ToggleGroup.Root>
  {/if}
  {#if application && hasDocuments}
    <div class="flex items-center gap-0.5">
      {#if application.hasDocx}
        <a
          data-slot="button"
          class={buttonVariants({
            size: 'sm',
            variant: 'ghost',
            class: 'h-7 gap-1 px-1.5 text-xs @xl:px-2'
          })}
          href={api.getDocxDownloadUrl(application.id)}
          download
          onclick={onDownload}
          aria-label="Baixar em Word"
          title="Baixar em Word"
        >
          <Download class="hidden size-3.5 @md:block" aria-hidden="true" /> Word
        </a>
      {/if}
      {#if application.hasPdf}
        <a
          data-slot="button"
          class={buttonVariants({
            size: 'sm',
            variant: 'ghost',
            class: 'h-7 gap-1 px-1.5 text-xs @xl:px-2'
          })}
          href={api.getPdfDownloadUrl(application.id)}
          download
          onclick={onDownload}
          aria-label="Baixar em PDF"
          title="Baixar em PDF"
        >
          <Download class="hidden size-3.5 @md:block" aria-hidden="true" /> PDF
        </a>
      {/if}
    </div>
  {/if}
  {#if stale}
    <Button
      size="sm"
      variant="outline"
      class="text-warning h-7 px-2 text-xs"
      aria-label="Arquivos desatualizados. Gerar de novo"
      title="O currículo mudou depois destes arquivos"
      disabled={running}
      onclick={onGenerate}
    >
      Gerar de novo
    </Button>
  {/if}
  {#if plan && !showPdf}
    <Button
      size="sm"
      variant="ghost"
      class="h-7 gap-1 px-1.5 text-xs @xl:px-2"
      aria-label="Itens: escolher o que aparece no currículo"
      title="Escolher o que aparece no currículo"
      disabled={running}
      onclick={() => (itemsOpen = true)}
    >
      <ListChecks class="size-3.5" aria-hidden="true" /> Itens
    </Button>
  {/if}
{/snippet}

<Tabs.Root
  value={tab}
  onValueChange={(value) => onTabChange(value as SideTab)}
  class={cn(
    'bg-card flex min-h-0 flex-col gap-0',
    !inSheet && 'border-border h-dvh border-l',
    className
  )}
>
  <div class={cn('border-border shrink-0 border-b px-3 py-2', inSheet && 'pr-11')}>
    <Tabs.List class="w-full">
      <Tabs.Trigger value="resume" class="text-muted-foreground">Currículo</Tabs.Trigger>
      <Tabs.Trigger value="job" class="text-muted-foreground">Vaga</Tabs.Trigger>
      <Tabs.Trigger value="history" class="text-muted-foreground">
        Histórico
        {#if checkpoints.length}
          <span class="text-muted-foreground ml-1 text-xs tabular-nums">{checkpoints.length}</span>
        {/if}
      </Tabs.Trigger>
    </Tabs.List>
  </div>

  <Tabs.Content bind:ref={resumeTab} value="resume" class="flex min-h-0 flex-1 flex-col">
    <ResumePreviewPanel
      class="min-h-0 flex-1 border-0"
      mode={showPdf ? 'pdf' : plan ? 'review' : 'profile'}
      pdfUrl={application && showPdf
        ? api.getPdfDownloadUrl(application.id, { inline: true, version: application.updatedAt })
        : null}
      data={resume.data}
      sectionOrder={resume.sectionOrder}
      {density}
      {marks}
      selectedItemId={selectedItem?.itemId ?? null}
      onSelectItem={(item) => onSelectItem(selectedItem?.itemId === item.itemId ? null : item)}
      pdfPageCount={application?.pageCount ?? null}
      inSheet
      toolbar={application ? resumeToolbar : undefined}
    />
    {#if passage}
      {#key passage.item.itemId}
        <PassagePopover
          item={passage.item}
          anchor={passage.anchor}
          {running}
          {blockedReason}
          drafts={passageDrafts}
          onDraft={(intent, text) => onPassageDraft(passage.item, intent, text)}
          onSend={(intent, text) => onAsk(passage.item, intent, text)}
          onEdit={() => onEdit(passage.item)}
          onHide={() => onItems({ visibility: [{ itemId: passage.item.itemId, included: false }] })}
          onMove={(direction) => onItems({ move: { itemId: passage.item.itemId, direction } })}
          onClose={() => onSelectItem(null)}
        />
      {/key}
    {/if}
  </Tabs.Content>

  <Tabs.Content value="job" class="min-h-0 flex-1">
    <ScrollArea class="h-full">
      <div class="p-4">
        {#if application?.jobAnalysis}
          <JobAnalysisDetails
            {application}
            analysis={application.jobAnalysis}
            {running}
            {blockedReason}
            {onCommand}
            onEditJob={() => (editJobOpen = true)}
            {onFocus}
            {prioritiesPending}
            {onApplyPriorities}
            {onDeclare}
            {onSource}
          />
        {:else}
          <p class="text-muted-foreground py-10 text-center text-sm">
            Cole a vaga no chat para ver a análise aqui.
          </p>
        {/if}
      </div>
    </ScrollArea>
  </Tabs.Content>

  <Tabs.Content value="history" class="min-h-0 flex-1">
    <ScrollArea class="h-full">
      <div class="p-4">
        {#if !timeline.length}
          <p class="text-muted-foreground mx-auto max-w-xs py-10 text-center text-sm">
            Cada mudança no currículo vira uma versão aqui, e você pode voltar a qualquer uma.
          </p>
        {:else}
          <ol class="border-border space-y-3 border-l pl-4">
            {#each timeline as checkpoint (checkpoint.id)}
              <li class="relative" data-checkpoint={checkpoint.id}>
                <span
                  class={[
                    'absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2',
                    checkpoint.id === currentCheckpointId
                      ? 'border-primary bg-primary'
                      : 'border-border bg-card'
                  ]}
                  aria-hidden="true"
                ></span>
                <div class="flex flex-wrap items-start gap-x-3 gap-y-1">
                  <div class="min-w-48 flex-1">
                    <p class="text-foreground truncate text-sm" title={checkpoint.label}>
                      {checkpoint.label}
                    </p>
                    <p class="text-muted-foreground text-xs">
                      {[
                        ORIGIN_LABEL[checkpoint.origin],
                        formatVersionTime(checkpoint.createdAt),
                        checkpoint.changeCount ? pluralChanges(checkpoint.changeCount) : ''
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  {#if checkpoint.id === currentCheckpointId}
                    <Badge variant="secondary">Atual</Badge>
                  {:else}
                    <div class="-mx-2 flex shrink-0 sm:mx-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        class="text-muted-foreground px-2 text-xs"
                        aria-label={`Comparar com a atual: ${checkpoint.label}`}
                        onclick={() => {
                          compareFrom = checkpoint.id;
                          compareOpen = true;
                        }}
                      >
                        Comparar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        class="text-muted-foreground px-2 text-xs"
                        aria-label={`Restaurar: ${checkpoint.label}`}
                        disabled={running}
                        onclick={() => onRestore(checkpoint)}
                      >
                        Restaurar
                      </Button>
                    </div>
                  {/if}
                </div>
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    </ScrollArea>
  </Tabs.Content>
</Tabs.Root>

{#if plan}
  <PlanItemsDialog
    bind:open={itemsOpen}
    {plan}
    {profile}
    busy={running}
    onSave={(visibility) => onItems({ visibility })}
  />
{/if}
{#if application}
  <EditJobDialog
    bind:open={editJobOpen}
    jobText={application.rawJobText}
    hasPlan={Boolean(plan)}
    onSave={onReanalyze}
  />
  <VersionCompareDialog
    bind:open={compareOpen}
    applicationId={application.id}
    {checkpoints}
    fromId={compareFrom}
    onRestore={running ? undefined : onRestore}
  />
{/if}
