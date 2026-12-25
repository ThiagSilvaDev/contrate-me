<script lang="ts">
  import { Eye } from '@lucide/svelte';
  import type { TailoredResumeData } from '@vitfolio/shared';
  import { appState } from '$lib/app-state.svelte.js';
  import { buttonVariants } from '$lib/components/ui/button/index.js';
  import * as Sheet from '$lib/components/ui/sheet/index.js';
  import type { PreviewParts } from '../../applications/preview/preview-parts.js';
  import ResumePreview from '../../applications/preview/ResumePreview.svelte';

  /**
   * The résumé taking shape beside a form. On a small screen there is no room beside it, so a
   * button opens the page over the form.
   */
  interface Props {
    data: TailoredResumeData;
    parts?: PreviewParts;
    /** The page is being filled, so its blank lines pulse. */
    busy?: boolean;
  }

  let { data, parts, busy = false }: Props = $props();

  let aside = $state<HTMLElement>();
  let sheetOpen = $state(false);

  const sectionOrder = $derived(appState.settings?.defaultSectionOrder ?? []);
  /** Pointing at a part goes back to the form, which is under the sheet. */
  const sheetParts = $derived(
    parts && {
      ...parts,
      onSelect: (id: string) => {
        sheetOpen = false;
        parts.onSelect(id);
      }
    }
  );

  // Only the box of the page scrolls, never the form.
  $effect(() => {
    const id = parts?.selectedId;
    if (!id || !aside) return;
    const part = [...aside.querySelectorAll<HTMLElement>('[data-preview-part]')].find(
      ({ dataset }) => dataset.previewPart === id
    );
    if (!part) return;
    const box = aside.getBoundingClientRect();
    const target = part.getBoundingClientRect();
    if (target.top < box.top || target.bottom > box.bottom) {
      aside.scrollTop += target.top - box.top - 24;
    }
  });
</script>

{#snippet page(pageParts: PreviewParts | undefined)}
  <div class={busy ? 'motion-safe:animate-pulse' : ''}>
    <ResumePreview {data} {sectionOrder} parts={pageParts} placeholders />
  </div>
{/snippet}

<!-- Stays in reach while the form scrolls: the button above it, the page beside it. -->
<div
  class="sticky top-2 z-20 order-first ml-auto w-fit lg:static lg:order-none lg:ml-0 lg:w-auto lg:self-stretch"
>
  <div class="lg:hidden">
    <Sheet.Root bind:open={sheetOpen}>
      <Sheet.Trigger type="button" class={buttonVariants({ variant: 'outline' })}>
        <Eye class="size-4" aria-hidden="true" />
        Ver a página
      </Sheet.Trigger>
      <Sheet.Content side="bottom" class="data-[side=bottom]:h-[88dvh]">
        <Sheet.Header>
          <Sheet.Title>Seu currículo até aqui</Sheet.Title>
          <Sheet.Description>
            {parts
              ? 'Toque em um trecho para conferir.'
              : 'A página se forma com o que você conta.'}
          </Sheet.Description>
        </Sheet.Header>
        <!-- Focusable, so the keyboard can scroll it. -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
          role="region"
          aria-label="Prévia do currículo"
          tabindex="0"
          class="min-h-0 flex-1 overflow-y-auto px-4 pb-6"
        >
          {@render page(sheetParts)}
        </div>
      </Sheet.Content>
    </Sheet.Root>
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    bind:this={aside}
    role="region"
    aria-label="Prévia do currículo"
    tabindex="0"
    class="focus-visible:ring-ring sticky top-6 hidden max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-lg shadow-lg outline-none focus-visible:ring-2 lg:block"
  >
    {@render page(parts)}
  </div>
</div>
