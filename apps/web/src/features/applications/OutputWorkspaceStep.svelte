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

<div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
  <div class="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
    <GenerationTimeline {generating} {progressEvents} />

    {#if pdfPreview && !application.pdfExportError}
      <section
        aria-labelledby="output-preview-title"
        class="panel flex h-[calc(100dvh-8rem)] min-h-[32rem] flex-col overflow-hidden"
      >
        <h2
          id="output-preview-title"
          class="border-border bg-muted/60 text-foreground shrink-0 border-b px-4 py-2.5 text-sm font-semibold"
        >
          Prévia do PDF
        </h2>
        <iframe title="Prévia do currículo em PDF" src={pdfPreview} class="min-h-0 w-full flex-1"
        ></iframe>
      </section>
    {:else if !generating && !application.hasDocx}
      <section class="panel flex flex-col items-center border-dashed px-6 py-14 text-center">
        <span class="bg-muted text-muted-foreground grid size-11 place-items-center rounded-full">
          <FileText class="size-5" aria-hidden="true" />
        </span>
        <h2 class="text-foreground mt-3 text-base font-semibold">Nenhum arquivo gerado ainda</h2>
        <p class="text-muted-foreground mt-1 max-w-sm text-sm">
          Aprove a revisão para gerar o currículo em Word e PDF.
        </p>
        {#if application.tailoringPlan}
          <Button variant="outline" class="mt-4 rounded-lg" onclick={onEdit}>
            <Pencil class="size-3.5" aria-hidden="true" />
            Voltar para a revisão
          </Button>
        {/if}
      </section>
    {/if}

    {#if application.hasDocx}
      <Collapsible.Root class="panel group/text" bind:open={textExpanded}>
        <Collapsible.Trigger
          class="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left text-sm font-semibold"
        >
          Texto extraído do Word
          <ChevronDown
            class="text-muted-foreground size-4 transition-transform group-data-[state=open]/text:rotate-180"
            aria-hidden="true"
          />
        </Collapsible.Trigger>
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
  </div>

  <aside class="min-w-0 space-y-4 lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1">
    <section aria-labelledby="output-files-title" class="panel p-4">
      <h2 id="output-files-title" class="text-foreground text-sm font-semibold">
        Arquivos do currículo
      </h2>
      {#if application.hasDocx || application.hasPdf}
        <p class="text-muted-foreground mt-1 text-xs">
          Envie o formato que a vaga pedir.
          {#if application.pageCount && !application.pdfExportError}
            {`PDF de ${application.pageCount} ${application.pageCount === 1 ? 'página' : 'páginas'}.`}
          {/if}
        </p>
      {/if}

      {#if warning && !generating}
        <p role="status" class="bg-warning/10 text-warning mt-3 rounded-lg px-3 py-2 text-sm">
          {#if warning === 'review-draft'}
            Salve as alterações na revisão antes de gerar o currículo.
          {:else if warning === 'review-stale'}
            A revisão mudou depois destes arquivos. Gere novamente para incluí-la.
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

      {#if application.hasDocx || application.hasPdf}
        <div class="mt-4 grid gap-2">
          {#if application.hasDocx}
            <Button
              href={api.getDocxDownloadUrl(application.id)}
              size="lg"
              class="w-full rounded-lg"
              aria-disabled={generating}
              onclick={(event) => {
                if (generating) event.preventDefault();
              }}
            >
              <Download class="size-4" aria-hidden="true" />
              Baixar Word (.docx)
            </Button>
          {/if}
          {#if application.hasPdf}
            <Button
              href={api.getPdfDownloadUrl(application.id)}
              variant="outline"
              size="lg"
              class="w-full rounded-lg"
              aria-disabled={generating}
              onclick={(event) => {
                if (generating) event.preventDefault();
              }}
            >
              <Download class="size-4" aria-hidden="true" />
              {application.pdfExportError ? 'Baixar PDF anterior' : 'Baixar PDF'}
            </Button>
          {/if}
        </div>
      {/if}
    </section>

    {#if application.tailoringPlan}
      <section aria-labelledby="output-adjust-title" class="panel space-y-3 p-4">
        <h2 id="output-adjust-title" class="text-foreground text-sm font-semibold">
          Ajustar e gerar novamente
        </h2>
        <Select.Root
          type="single"
          value={density}
          disabled={generating}
          onValueChange={(value) => {
            if (value === 'normal' || value === 'compact') density = value;
          }}
        >
          <Select.Trigger class="w-full" aria-label="Densidade dos arquivos">
            {density === 'compact' ? 'Densidade compacta' : 'Densidade normal'}
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="normal" label="Densidade normal">Densidade normal</Select.Item>
            <Select.Item value="compact" label="Densidade compacta">Densidade compacta</Select.Item>
          </Select.Content>
        </Select.Root>
        <Button
          variant="outline"
          aria-expanded={showSectionOrder}
          aria-controls="output-section-order"
          class="w-full justify-between rounded-lg"
          onclick={() => (showSectionOrder = !showSectionOrder)}
        >
          <span class="inline-flex items-center gap-1.5">
            <ListOrdered class="size-4" aria-hidden="true" />
            Ordem das seções{customOrder ? ' (personalizada)' : ''}
          </span>
          <ChevronDown
            class={['size-3.5 transition-transform', showSectionOrder && 'rotate-180']}
            aria-hidden="true"
          />
        </Button>
        {#if showSectionOrder}
          <div id="output-section-order">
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
        <div class="border-border flex flex-wrap gap-2 border-t pt-3">
          <Button
            class="flex-1 rounded-lg"
            variant={warning === 'review-stale' || warning === 'unknown' ? 'default' : 'outline'}
            onclick={() => onRegenerate(density)}
            disabled={!canRegenerate || generating}
          >
            <RefreshCw class={['size-4', generating && 'animate-spin']} aria-hidden="true" />
            {generating ? 'Gerando…' : 'Gerar novamente'}
          </Button>
          <Button variant="ghost" class="rounded-lg" onclick={onEdit} disabled={generating}>
            <Pencil class="size-4" aria-hidden="true" />
            Editar revisão
          </Button>
        </div>
      </section>
    {/if}
  </aside>
</div>
