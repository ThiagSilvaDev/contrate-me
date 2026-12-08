<script lang="ts">
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import ErrorAlert from '../../components/ui/ErrorAlert.svelte';
  import { ChevronDown, Download, FileText, ListOrdered, Pencil, RefreshCw } from '@lucide/svelte';
  import type {
    ApplicationDetail,
    DensityPreset,
    GenerateProgressEvent,
    ResumeSectionKey
  } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import { api } from '../../lib/api/index.js';
  import { buildPdfPreviewUrl } from '../../lib/pdf-preview.js';
  import { toast } from '../../lib/toast.svelte.js';
  import GenerationTimeline from './output/GenerationTimeline.svelte';
  import SectionOrderEditor from './review/SectionOrderEditor.svelte';
  import type { OutputWarning } from './workspace-state.js';

  interface Props {
    application: ApplicationDetail;
    generating: boolean;
    progressEvents: GenerateProgressEvent[];
    canRegenerate: boolean;
    warning: OutputWarning;
    /** Order used when the plan has none of its own (from the Template page). */
    defaultSectionOrder: ResumeSectionKey[];
    /** Receives the application after the section order is saved to its plan. */
    onPlanSaved: (application: ApplicationDetail) => void;
    onEdit: () => void;
    onRegenerate: (density: DensityPreset) => void;
  }

  let {
    application,
    generating,
    progressEvents,
    canRegenerate,
    warning,
    defaultSectionOrder,
    onPlanSaved,
    onEdit,
    onRegenerate
  }: Props = $props();

  let textExpanded = $state(false);
  let extracted = $state<{ version: string; loading: boolean; text?: string; error?: string }>();
  const version = $derived(`${application.id}:${application.updatedAt}`);

  async function loadText() {
    const requestedVersion = version;
    extracted = { version: requestedVersion, loading: true };
    try {
      const { text } = await api.getDocxText(application.id);
      if (version === requestedVersion)
        extracted = { version: requestedVersion, loading: false, text };
    } catch {
      if (version === requestedVersion) {
        extracted = {
          version: requestedVersion,
          loading: false,
          error: 'Não foi possível extrair o texto do Word.'
        };
      }
    }
  }

  $effect(() => {
    if (textExpanded && application.hasDocx && extracted?.version !== version) void loadText();
  });

  let density = $derived(application.densityPreset);

  let showSectionOrder = $state(false);
  let savingOrder = $state(false);
  const customOrder = $derived(Boolean(application.tailoringPlan?.sectionOrder?.length));
  const sectionOrder = $derived(
    customOrder ? (application.tailoringPlan?.sectionOrder ?? []) : defaultSectionOrder
  );

  /** The order lives in the plan, so it is saved there and applies on the next generation. */
  async function saveSectionOrder(next: ResumeSectionKey[]) {
    const plan = application.tailoringPlan;
    if (!plan || savingOrder) return;
    savingOrder = true;
    try {
      onPlanSaved(await api.saveTailoringPlan(application.id, { ...plan, sectionOrder: next }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar a ordem das seções');
    } finally {
      savingOrder = false;
    }
  }

  const pdfPreview = $derived(
    application.hasPdf
      ? buildPdfPreviewUrl(
          api.getPdfDownloadUrl(application.id, { inline: true, version: application.updatedAt })
        )
      : null
  );
</script>

<div class="space-y-4">
  <GenerationTimeline {generating} {progressEvents} />

  <section class="border-border bg-card rounded-2xl border p-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-base font-semibold">Arquivos do currículo</h2>
        {#if application.hasDocx || application.hasPdf}
          <p class="text-muted-foreground mt-1 text-sm">
            Use o formato solicitado pela vaga.{#if application.pageCount && !application.pdfExportError}
              PDF de {application.pageCount} {application.pageCount === 1 ? 'página' : 'páginas'}.
            {/if}
          </p>
        {/if}
      </div>
      <div class="flex flex-wrap items-center gap-2">
        {#if application.tailoringPlan}
          <Button variant="ghost" size="sm" onclick={onEdit} disabled={generating}>
            <Pencil class="size-4" aria-hidden="true" />
            Editar revisão
          </Button>
        {/if}
        {#if application.hasPdf}
          <Button
            href={api.getPdfDownloadUrl(application.id)}
            variant="outline"
            size="sm"
            aria-disabled={generating}
            onclick={(event) => {
              if (generating) event.preventDefault();
            }}
          >
            <Download class="size-4" aria-hidden="true" />
            {application.pdfExportError ? 'Baixar PDF anterior' : 'Baixar PDF'}
          </Button>
        {/if}
        {#if application.hasDocx}
          <Button
            href={api.getDocxDownloadUrl(application.id)}
            size="sm"
            aria-disabled={generating}
            onclick={(event) => {
              if (generating) event.preventDefault();
            }}
          >
            <Download class="size-4" aria-hidden="true" />
            Baixar Word
          </Button>
        {/if}
      </div>
    </div>

    {#if warning && !generating}
      <p role="status" class="bg-warning/10 text-warning mt-3 rounded-lg px-3 py-2 text-sm">
        {#if warning === 'review-draft'}
          Salve as alterações na Revisão Interativa antes de gerar o currículo.
        {:else if warning === 'review-stale'}
          Gere novamente para incluir a última revisão nos arquivos.
        {:else}
          Estes arquivos são de uma versão anterior. Gere novamente para usar a revisão atual.
        {/if}
      </p>
    {/if}
    {#if application.pdfExportError && !generating}
      <p role="status" class="bg-warning/10 text-warning mt-3 rounded-lg px-3 py-2 text-sm">
        {application.pdfExportError}
      </p>
    {/if}

    {#if application.tailoringPlan}
      <div class="border-border mt-4 flex flex-wrap items-center gap-2 border-t pt-3">
        <Select.Root
          type="single"
          value={density}
          disabled={generating}
          onValueChange={(value) => {
            if (value === 'normal' || value === 'compact') density = value;
          }}
        >
          <Select.Trigger size="sm" aria-label="Densidade dos arquivos">
            {density === 'compact' ? 'Densidade compacta' : 'Densidade normal'}
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="normal" label="Densidade normal">Densidade normal</Select.Item>
            <Select.Item value="compact" label="Densidade compacta">Densidade compacta</Select.Item>
          </Select.Content>
        </Select.Root>
        <Button
          variant="outline"
          size="sm"
          onclick={() => onRegenerate(density)}
          disabled={!canRegenerate || generating}
        >
          <RefreshCw class="size-4" aria-hidden="true" />
          Gerar novamente
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={showSectionOrder}
          aria-controls="output-section-order"
          onclick={() => (showSectionOrder = !showSectionOrder)}
        >
          <ListOrdered class="size-4" aria-hidden="true" />
          Ordem das seções{customOrder ? ' (personalizada)' : ''}
          <ChevronDown
            class={['size-3.5 transition-transform', showSectionOrder && 'rotate-180']}
            aria-hidden="true"
          />
        </Button>
      </div>
      {#if showSectionOrder}
        <div id="output-section-order" class="mt-3">
          <p class="text-muted-foreground mb-2 text-xs">
            Vale só para esta candidatura. Gere novamente para aplicar nos arquivos.
          </p>
          <SectionOrderEditor
            order={sectionOrder}
            onchange={saveSectionOrder}
            compact
            saving={savingOrder || generating || !canRegenerate}
          />
        </div>
      {/if}
    {/if}
  </section>

  {#if application.hasDocx}
    <Collapsible.Root class="border-border bg-card rounded-xl border" bind:open={textExpanded}>
      <Collapsible.Trigger class="w-full cursor-pointer px-4 py-3 text-left text-sm font-semibold"
        >Texto extraído do Word</Collapsible.Trigger
      >
      <Collapsible.Content>
        <div class="border-border space-y-2 border-t p-4">
          {#if !extracted || extracted.version !== version || extracted.loading}
            <p role="status" class="text-muted-foreground text-sm">Extraindo texto…</p>
          {:else if extracted.error}
            <ErrorAlert title={extracted.error} onRetry={loadText} />
          {:else}
            <pre
              class="text-foreground max-h-96 overflow-auto text-sm wrap-break-word whitespace-pre-wrap">{extracted.text}</pre>
          {/if}
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  {/if}

  {#if pdfPreview && !application.pdfExportError}
    <section
      class="border-border bg-card flex h-screen flex-col overflow-hidden rounded-2xl border"
    >
      <h2 class="border-border shrink-0 border-b px-4 py-3 text-sm font-semibold">Prévia em PDF</h2>
      <iframe title="Prévia do currículo em PDF" src={pdfPreview} class="min-h-0 w-full flex-1"
      ></iframe>
    </section>
  {:else if !generating && !application.hasDocx}
    <p class="text-muted-foreground flex items-center gap-2 py-8 text-sm">
      <FileText class="size-4" aria-hidden="true" />
      Gere o currículo para baixar o documento.
    </p>
  {/if}
</div>
