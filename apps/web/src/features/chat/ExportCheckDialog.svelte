<script lang="ts">
  import { Check, TriangleAlert } from '@lucide/svelte';
  import type { ApplicationDetail, FullProfile, ResumeSectionKey } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { exportCheck, type ExportCheckId } from './export-check.js';

  interface Props {
    open: boolean;
    application: ApplicationDetail;
    profile: FullProfile;
    defaultSectionOrder: ResumeSectionKey[];
    onConfirm: () => void;
    onShowJob: () => void;
  }

  let {
    open = $bindable(),
    application,
    profile,
    defaultSectionOrder,
    onConfirm,
    onShowJob
  }: Props = $props();

  /** Points the job tab explains in full. */
  const IN_JOB_TAB: ExportCheckId[] = ['missing', 'partial', 'eligibility'];

  const items = $derived(open ? exportCheck(application, profile, defaultSectionOrder) : []);
  const jobHasMore = $derived(items.some(({ id }) => IN_JOB_TAB.includes(id)));
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-md">
    <Dialog.Header class="pr-8">
      <Dialog.Title>Antes de gerar o Word e o PDF</Dialog.Title>
      <Dialog.Description>Confira estes pontos. Nenhum deles impede de gerar.</Dialog.Description>
    </Dialog.Header>

    <div class="min-h-0 space-y-3 overflow-y-auto">
      <ul class="space-y-3">
        {#each items as item (item.id)}
          {@const attention = item.level === 'attention'}
          {@const Icon = attention ? TriangleAlert : Check}
          <li class="flex items-start gap-2.5" data-export-check={item.id}>
            <Icon
              class={[
                'mt-0.5 size-4 shrink-0',
                attention ? 'text-warning' : 'text-muted-foreground'
              ]}
              aria-hidden="true"
            />
            <div class="min-w-0 flex-1">
              <p class={['text-sm', attention ? 'text-foreground font-medium' : 'text-foreground']}>
                <span class="sr-only">{attention ? 'Atenção: ' : 'Certo: '}</span>{item.title}
              </p>
              {#if item.detail}
                <p class="text-muted-foreground text-[13px] leading-relaxed wrap-anywhere">
                  {item.detail}
                </p>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
      {#if jobHasMore}
        <Button
          variant="link"
          size="sm"
          class="text-foreground ml-6.5 px-0 underline"
          onclick={() => {
            open = false;
            onShowJob();
          }}
        >
          Ver na aba Vaga
        </Button>
      {/if}
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>Voltar</Button>
      <Button
        onclick={() => {
          open = false;
          onConfirm();
        }}
      >
        Gerar Word e PDF
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
