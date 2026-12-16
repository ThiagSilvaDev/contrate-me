<script lang="ts" module>
  export type SideTab = 'resume' | 'job' | 'history';
</script>

<script lang="ts">
  import {
    buildResumeDataFromPlan,
    buildResumeDataFromProfile,
    type ApplicationDetail,
    type ChatCheckpoint,
    type ChatCommand,
    type ChatIntent,
    type DensityPreset,
    type FullProfile,
    type ResumeSectionKey
  } from '@contrate-me/shared';
  import {
    Download,
    FileDown,
    History,
    MessageCircleQuestion,
    MessageSquarePlus,
    PencilLine,
    RotateCcw,
    Sparkles,
    X
  } from '@lucide/svelte';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import { ScrollArea } from '$lib/components/ui/scroll-area/index.js';
  import * as Tabs from '$lib/components/ui/tabs/index.js';
  import { cn } from '$lib/utils.js';
  import JobAnalysisDetails from './JobAnalysisDetails.svelte';
  import { FIT_STATUS, PRIORITY_LABEL } from './fit-presentation.js';
  import ResumePreviewPanel from '../applications/preview/ResumePreviewPanel.svelte';
  import { api } from '../../lib/api/index.js';
  import { documentsStale } from './chat-model.js';
  import { buildPreviewMarks, type PreviewItem } from './preview-marks.js';

  interface Props {
    application: ApplicationDetail | null;
    profile: FullProfile;
    checkpoints: ChatCheckpoint[];
    changedItemIds: ReadonlySet<string>;
    selectedItem: PreviewItem | null;
    tab: SideTab;
    running: boolean;
    defaultSectionOrder: ResumeSectionKey[];
    inSheet?: boolean;
    onTabChange: (tab: SideTab) => void;
    onSelectItem: (item: PreviewItem | null) => void;
    /** Opens the text field about an item, to change it or to ask about it. */
    onAsk: (item: PreviewItem, intent: ChatIntent) => void;
    onCommand: (command: ChatCommand) => void;
    onEdit: (item: PreviewItem) => void;
    onGenerate: () => void;
    onRestore: (checkpoint: ChatCheckpoint) => void;
    class?: string;
  }

  let {
    application,
    profile,
    checkpoints,
    changedItemIds,
    selectedItem,
    tab,
    running,
    defaultSectionOrder,
    inSheet = false,
    onTabChange,
    onSelectItem,
    onAsk,
    onCommand,
    onEdit,
    onGenerate,
    onRestore,
    class: className
  }: Props = $props();

  const plan = $derived(application?.tailoringPlan ?? null);
  const data = $derived(
    plan ? buildResumeDataFromPlan(profile, plan) : buildResumeDataFromProfile(profile)
  );
  const marks = $derived(plan ? buildPreviewMarks(profile, plan, changedItemIds) : undefined);
  const sectionOrder = $derived(
    plan?.sectionOrder?.length ? plan.sectionOrder : defaultSectionOrder
  );
  const density = $derived<DensityPreset>(application?.densityPreset ?? 'normal');
  const stale = $derived(documentsStale(application));
  const hasDocuments = $derived(Boolean(application?.hasDocx || application?.hasPdf));
  const fit = $derived(application?.fitAssessment ?? null);
  // Newest first: the timeline reads like a history.
  const timeline = $derived([...checkpoints].reverse());
  const currentCheckpointId = $derived(checkpoints.at(-1)?.id ?? null);

  const ORIGIN_LABEL: Record<ChatCheckpoint['origin'], string> = {
    initial: 'Salva',
    ai: 'IA',
    manual: 'Você',
    restore: 'Restaurada'
  };

  function formatTime(iso: string): string {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
</script>

{#snippet resumeToolbar()}
  <Button size="sm" disabled={!plan || running} onclick={onGenerate} class="gap-1.5">
    <FileDown class="size-3.5" aria-hidden="true" />
    {hasDocuments ? 'Gerar de novo' : 'Gerar Word & PDF'}
  </Button>
  {#if stale}
    <Badge variant="outline" class="border-warning/30 bg-warning/10 text-warning text-[11px]">
      Desatualizado
    </Badge>
  {/if}
  {#if application && hasDocuments}
    <div class="ml-auto flex items-center gap-1">
      {#if application.hasDocx}
        <a
          class={buttonVariants({ size: 'sm', variant: 'ghost', class: 'h-7 gap-1 px-2 text-xs' })}
          href={api.getDocxDownloadUrl(application.id)}
          download
        >
          <Download class="size-3.5" aria-hidden="true" /> Word
        </a>
      {/if}
      {#if application.hasPdf}
        <a
          class={buttonVariants({ size: 'sm', variant: 'ghost', class: 'h-7 gap-1 px-2 text-xs' })}
          href={api.getPdfDownloadUrl(application.id)}
          download
        >
          <Download class="size-3.5" aria-hidden="true" /> PDF
        </a>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet selectionBar()}
  {#if selectedItem}
    <div class="flex flex-wrap items-center gap-2" data-preview-selection>
      <p class="text-foreground min-w-0 flex-1 truncate text-xs font-medium">
        {selectedItem.label}
      </p>
      <Button
        size="sm"
        variant="secondary"
        class="h-7 gap-1 text-xs"
        disabled={running}
        onclick={() => onAsk(selectedItem!, 'edit')}
      >
        <Sparkles class="size-3.5" aria-hidden="true" />
        Pedir ajuste
      </Button>
      <Button
        size="sm"
        variant="outline"
        class="h-7 gap-1 text-xs"
        disabled={running}
        onclick={() => onAsk(selectedItem!, 'question')}
      >
        <MessageSquarePlus class="size-3.5" aria-hidden="true" />
        Perguntar
      </Button>
      {#if selectedItem.editable}
        <Button
          size="sm"
          variant="outline"
          class="h-7 gap-1 text-xs"
          disabled={running}
          onclick={() => onEdit(selectedItem!)}
        >
          <PencilLine class="size-3.5" aria-hidden="true" />
          Editar texto
        </Button>
      {/if}
      <Button
        size="icon-sm"
        variant="ghost"
        class="size-7"
        aria-label="Limpar seleção"
        onclick={() => onSelectItem(null)}
      >
        <X class="size-3.5" aria-hidden="true" />
      </Button>
    </div>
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
      <Tabs.Trigger value="resume">Currículo</Tabs.Trigger>
      <Tabs.Trigger value="job">Vaga</Tabs.Trigger>
      <Tabs.Trigger value="history">
        Histórico
        {#if checkpoints.length}
          <span class="text-muted-foreground ml-1 text-[11px] tabular-nums"
            >{checkpoints.length}</span
          >
        {/if}
      </Tabs.Trigger>
    </Tabs.List>
  </div>

  <Tabs.Content value="resume" class="flex min-h-0 flex-1 flex-col">
    <ResumePreviewPanel
      class="min-h-0 flex-1 border-0"
      mode={plan ? 'review' : 'profile'}
      {data}
      {sectionOrder}
      {density}
      {marks}
      selectedItemId={selectedItem?.itemId ?? null}
      onSelectItem={(item) => onSelectItem(selectedItem?.itemId === item.itemId ? null : item)}
      pdfPageCount={application?.pageCount ?? null}
      inSheet
      toolbar={application ? resumeToolbar : undefined}
      footer={selectedItem ? selectionBar : undefined}
    />
  </Tabs.Content>

  <Tabs.Content value="job" class="min-h-0 flex-1">
    <ScrollArea class="h-full">
      <div class="space-y-5 p-4">
        {#if !application?.jobAnalysis}
          <p class="text-muted-foreground py-10 text-center text-sm">
            Cole a vaga no chat para ver a análise aqui.
          </p>
        {:else}
          <div>
            <p class="text-foreground text-base font-semibold">
              {application.jobAnalysis.title || application.jobTitle}
            </p>
            <p class="text-muted-foreground text-xs">
              {[
                application.jobAnalysis.company,
                application.jobAnalysis.seniority,
                application.jobAnalysis.location
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {#if application.jobAnalysis.summary}
              <p class="text-foreground/90 mt-2 text-sm">{application.jobAnalysis.summary}</p>
            {/if}
          </div>

          {#if fit}
            <section class="space-y-2" aria-labelledby="chat-fit-title">
              <div class="flex items-baseline justify-between gap-2">
                <h3 id="chat-fit-title" class="text-foreground text-sm font-semibold">
                  Requisitos × seu perfil
                </h3>
                <span class="text-foreground text-sm font-semibold tabular-nums">
                  {Math.round(fit.matchScore)}%
                </span>
              </div>
              <ul class="space-y-1.5">
                {#each fit.requirements as requirement (requirement.id)}
                  {@const status = FIT_STATUS[requirement.status]}
                  {@const Icon = status.icon}
                  <li
                    class="flex items-start gap-2 text-sm"
                    data-requirement-status={requirement.status}
                  >
                    <Icon class={['mt-0.5 size-4 shrink-0', status.text]} aria-hidden="true" />
                    <div class="min-w-0 flex-1">
                      <p class="text-foreground">
                        {requirement.text}
                        {#if requirement.focus === 'highlight'}
                          <Badge variant="secondary" class="ml-1 text-[10px]">Destacar</Badge>
                        {:else if requirement.focus === 'ignore'}
                          <Badge variant="outline" class="ml-1 text-[10px]">Ignorado</Badge>
                        {/if}
                      </p>
                      <p class="text-muted-foreground text-xs">
                        {PRIORITY_LABEL[requirement.priority]} · {status.label}{requirement.note
                          ? ` · ${requirement.note}`
                          : ''}
                      </p>
                    </div>
                  </li>
                {/each}
              </ul>
              <div class="flex flex-wrap gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={running}
                  onclick={() => onCommand('reassess')}
                >
                  <RotateCcw class="size-3.5" aria-hidden="true" />
                  Refazer diagnóstico
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={running}
                  onclick={() => onCommand('ask_questions')}
                >
                  <MessageCircleQuestion class="size-3.5" aria-hidden="true" />
                  Buscar novas perguntas
                </Button>
              </div>
            </section>
          {/if}

          <JobAnalysisDetails analysis={application.jobAnalysis} layout="sheet" />
        {/if}
      </div>
    </ScrollArea>
  </Tabs.Content>

  <Tabs.Content value="history" class="min-h-0 flex-1">
    <ScrollArea class="h-full">
      <div class="p-4">
        {#if !timeline.length}
          <div
            class="text-muted-foreground flex flex-col items-center gap-2 py-10 text-center text-sm"
          >
            <History class="size-5" aria-hidden="true" />
            Cada mudança no currículo vira uma versão aqui, e você pode voltar a qualquer uma.
          </div>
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
                <div class="flex items-start gap-2">
                  <div class="min-w-0 flex-1">
                    <p class="text-foreground truncate text-sm">{checkpoint.label}</p>
                    <p class="text-muted-foreground text-xs">
                      {ORIGIN_LABEL[checkpoint.origin]} · {formatTime(checkpoint.createdAt)}
                      {#if checkpoint.changeCount}· {checkpoint.changeCount} alteração(ões){/if}
                    </p>
                  </div>
                  {#if checkpoint.id === currentCheckpointId}
                    <Badge variant="secondary" class="shrink-0 text-[10px]">Atual</Badge>
                  {:else}
                    <Button
                      size="sm"
                      variant="ghost"
                      class="h-7 shrink-0 gap-1 px-2 text-xs"
                      disabled={running}
                      onclick={() => onRestore(checkpoint)}
                    >
                      <RotateCcw class="size-3.5" aria-hidden="true" />
                      Restaurar
                    </Button>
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
