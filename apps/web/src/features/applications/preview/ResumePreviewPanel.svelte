<script lang="ts">
  import type { Snippet } from 'svelte';
  import { mergeProps } from 'bits-ui';
  import { FileText, MousePointerClick, PanelRightClose, TriangleAlert, X } from '@lucide/svelte';
  import {
    estimateResumePages,
    type DensityPreset,
    type ResumeSectionKey,
    type TailoredResumeData
  } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { ScrollArea } from '$lib/components/ui/scroll-area/index.js';
  import * as Tooltip from '$lib/components/ui/tooltip/index.js';
  import { cn } from '$lib/utils.js';
  import ResumePreview from './ResumePreview.svelte';
  import { dismissPreviewHint, previewHintDismissed } from './preview-hint.js';
  import type { PreviewItem, PreviewMarks } from '../../chat/panel/preview-marks.js';

  export type ResumePreviewMode = 'profile' | 'review' | 'pdf' | 'html-fallback';

  interface Props {
    mode: ResumePreviewMode;
    data: TailoredResumeData;
    sectionOrder: ResumeSectionKey[];
    density?: DensityPreset;
    marks?: PreviewMarks;
    selectedItemId?: string | null;
    pdfUrl?: string | null;
    pdfPageCount?: number | null;
    pdfFallbackReason?: string | null;
    /** Removes the desktop hide toggle and adds clearance for the Sheet close button. */
    inSheet?: boolean;
    /** Renders flush edge-to-edge as the full-height right column on large screens. */
    docked?: boolean;
    onHide?: () => void;
    onSelectItem?: (item: PreviewItem) => void;
    /** Actions (export, stale badge…) shown with the page count in place of the title header. */
    toolbar?: Snippet;
    class?: string;
  }

  let {
    mode,
    data,
    sectionOrder,
    density = 'normal',
    marks,
    selectedItemId = null,
    pdfUrl = null,
    pdfPageCount = null,
    pdfFallbackReason = null,
    inSheet = false,
    docked = false,
    onHide,
    onSelectItem,
    toolbar,
    class: className
  }: Props = $props();

  const estimatedPages = $derived(estimateResumePages(data, density));
  const showPdf = $derived(mode === 'pdf' && Boolean(pdfUrl));

  const title = $derived(showPdf ? 'Prévia do PDF' : 'Prévia do currículo');
  const subtitle = $derived.by(() => {
    switch (mode) {
      case 'profile':
        return 'Perfil mestre';
      case 'review':
        return 'Revisão ao vivo';
      case 'html-fallback':
        return 'Prévia em HTML';
      case 'pdf':
        return null;
    }
  });

  const pageLabel = $derived.by(() => {
    if (showPdf && pdfPageCount && pdfPageCount > 0) {
      return `${pdfPageCount} ${pdfPageCount === 1 ? 'página' : 'páginas'}`;
    }
    if (!showPdf && estimatedPages > 0) {
      return `~${estimatedPages} ${estimatedPages === 1 ? 'página' : 'páginas'}`;
    }
    return null;
  });

  const pageTooltip = $derived(
    showPdf
      ? 'Contagem real de páginas do PDF gerado.'
      : 'Estimativa aproximada no layout Word. O PDF final informa a contagem exata.'
  );

  const interactive = $derived(mode === 'review' && Boolean(marks && onSelectItem));
  let viewport = $state<HTMLElement | null>(null);

  // With nothing to focus inside, the page itself takes the keyboard, so it can be scrolled.
  $effect(() => {
    if (viewport) viewport.tabIndex = interactive ? -1 : 0;
  });
  let hintDismissed = $state(previewHintDismissed());
  const hasChanges = $derived(
    Boolean(
      marks &&
        [
          marks.headline,
          marks.summary,
          ...[...marks.experienceBullets.values(), ...marks.projectBullets.values()].flat(),
          ...marks.skillCategories.values()
        ].some((item) => item?.changed)
    )
  );
</script>

{#snippet pageBadge()}
  {#if pageLabel}
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <span
            {...props}
            data-preview-pages
            class="border-border bg-card text-muted-foreground inline-flex h-6 items-center rounded-md border px-2 text-xs font-medium tabular-nums"
          >
            {#if toolbar}
              <span class="@xl:hidden">{pageLabel.replace(/páginas?/, 'pág.')}</span>
              <span class="hidden @xl:inline">{pageLabel}</span>
            {:else}
              {pageLabel}
            {/if}
          </span>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{pageTooltip}</Tooltip.Content>
    </Tooltip.Root>
  {/if}
{/snippet}

<Tooltip.Provider delayDuration={200}>
  <section
    aria-label={title}
    class={cn(
      'flex min-h-0 flex-col overflow-hidden',
      docked ? 'border-border bg-card text-card-foreground h-dvh border-l' : !inSheet && 'panel',
      className
    )}
  >
    {#if toolbar}
      <!-- One row: whoever passes a toolbar already names the panel (the chat's tab). -->
      <div class="border-border @container shrink-0 border-b px-3 py-1.5">
        <div class="flex min-h-7 flex-wrap items-center gap-1 @md:gap-1.5 @xl:gap-2">
          {@render toolbar()}
          <div class="ml-auto">{@render pageBadge()}</div>
        </div>
      </div>
    {:else}
      <header
        class={cn(
          'border-border bg-muted/50 flex shrink-0 items-center justify-between gap-2 border-b px-3.5 py-2.5',
          inSheet && 'pr-11'
        )}
      >
        <div class="flex min-w-0 items-center gap-2">
          <FileText class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
          <h2 class="text-foreground truncate text-sm font-semibold">{title}</h2>
          {#if subtitle}
            <span class="text-muted-foreground truncate text-xs">· {subtitle}</span>
          {/if}
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          {@render pageBadge()}

          {#if !inSheet && onHide}
            <Tooltip.Root>
              <Tooltip.Trigger>
                {#snippet child({ props })}
                  <Button
                    {...mergeProps(props, { onclick: onHide })}
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Ocultar prévia do currículo"
                    class="text-muted-foreground hover:text-foreground rounded-md"
                  >
                    <PanelRightClose class="size-4" aria-hidden="true" />
                  </Button>
                {/snippet}
              </Tooltip.Trigger>
              <Tooltip.Content>Ocultar prévia</Tooltip.Content>
            </Tooltip.Root>
          {/if}
        </div>
      </header>
    {/if}

    {#if mode === 'html-fallback' && pdfFallbackReason}
      <div
        role="status"
        class="border-border bg-warning/10 text-warning flex shrink-0 items-start gap-2 border-b px-3.5 py-2 text-xs"
      >
        <TriangleAlert class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>{pdfFallbackReason}</span>
      </div>
    {/if}

    {#if showPdf && pdfUrl}
      <iframe
        title="Prévia do currículo em PDF"
        src={`${pdfUrl}#navpanes=0&view=FitH`}
        class="min-h-0 w-full flex-1"
      ></iframe>
    {:else}
      <ScrollArea bind:viewportRef={viewport} class="bg-muted/35 min-h-0 flex-1 overflow-hidden">
        <div class="p-3 sm:p-4">
          {#if interactive && (!hintDismissed || hasChanges)}
            <!-- Scrolls away with the page, so it takes no fixed space. -->
            <div class="mb-2 space-y-1 px-1">
              {#if !hintDismissed}
                <div class="text-foreground flex items-start gap-2 text-sm">
                  <MousePointerClick class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <p class="min-w-0 flex-1">
                    Clique em qualquer trecho para pedir um ajuste, perguntar ou editar.
                  </p>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    class="text-muted-foreground -mt-0.5"
                    aria-label="Dispensar a dica"
                    title="Dispensar a dica"
                    onclick={() => {
                      hintDismissed = true;
                      dismissPreviewHint();
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </div>
              {/if}
              {#if hasChanges}
                <p class="text-muted-foreground flex items-center gap-1.5 text-xs">
                  <span
                    class="border-success/65 bg-success/8 h-3.5 w-3 shrink-0 border-l-2"
                    aria-hidden="true"
                  ></span>
                  Alterado na última mudança
                </p>
              {/if}
            </div>
          {/if}
          <ResumePreview
            {data}
            {sectionOrder}
            {density}
            marks={mode === 'review' ? marks : undefined}
            {selectedItemId}
            {onSelectItem}
          />
        </div>
      </ScrollArea>
    {/if}
  </section>
</Tooltip.Provider>
