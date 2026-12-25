<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { nextActions, type ApplicationTrackingInput } from '@vitfolio/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { toast } from '$lib/toast.svelte.js';
  import { followUpText, waitingText } from './next-actions.js';
  import { newsOptions, silenceOptions, type NewsOption } from './tracking-news.js';
  import { fromDateTimeField, toDateTimeField } from './tracking-dates.js';
  import type { TrackingController } from './tracking.svelte.js';

  interface Props {
    tracking: TrackingController;
    /**
     * Where the keyboard goes when the change removed the button that opened the dialog; the
     * start of the page by default.
     */
    onLostFocus?: () => void;
  }

  let {
    tracking,
    onLostFocus = () => document.querySelector('main')?.focus({ preventScroll: true })
  }: Props = $props();

  let content = $state<HTMLElement | null>(null);
  let message = $state('');
  let copied = $state(false);
  let interviewDate = $state('');
  let dateError = $state('');

  const item = $derived(tracking.item);
  const saving = $derived(Boolean(item && tracking.isSaving(item.id)));
  const job = $derived(item ? [item.jobTitle, item.companyName].filter(Boolean).join(' · ') : '');
  /** Why the application is among the next actions; null when it is not waiting for the user. */
  const due = $derived(item && tracking.open ? nextActions([item], new Date())[0] : undefined);
  const jobUrl = $derived(item?.jobUrl && /^https?:\/\//i.test(item.jobUrl) ? item.jobUrl : null);

  // Every opening, and every view, starts from what is registered.
  $effect(() => {
    if (!tracking.open || !tracking.item) return;
    const { view, item: shown } = tracking;
    untrack(() => {
      message = view === 'follow-up' ? followUpText(shown) : '';
      copied = false;
      interviewDate = toDateTimeField(shown.tracking.interviewDate);
      dateError = '';
    });
  });

  /** The pressed button is gone, so the keyboard goes to the start of the next view. */
  async function changeView(view: NonNullable<NewsOption['view']>) {
    tracking.view = view;
    await tick();
    content?.querySelector<HTMLElement>('[data-start]')?.focus();
  }

  function register(input: ApplicationTrackingInput) {
    if (item) void tracking.register(item, input);
  }

  function choose({ input, view }: NewsOption) {
    if (view) void changeView(view);
    else if (input) register(input);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      copied = true;
      toast.success('Mensagem copiada.');
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto para copiar manualmente.');
    }
  }

  function saveDate(event: SubmitEvent) {
    event.preventDefault();
    const date = fromDateTimeField(interviewDate);
    if (!date) {
      dateError = 'Informe o dia e a hora, ou escolha “Ainda não sei a data”.';
      content?.querySelector<HTMLElement>('#interview-date')?.focus();
      return;
    }
    register({ status: 'interview', interviewDate: date });
  }
</script>

{#snippet options(label: string, items: NewsOption[], start = false)}
  {#if items.length}
    <section class="space-y-2" aria-label={label}>
      <h3 class="text-muted-foreground text-xs font-medium">{label}</h3>
      <div class="grid gap-2">
        {#each items as option, index (option.label)}
          <Button
            variant="outline"
            class="h-10 justify-start px-3"
            disabled={saving}
            data-start={start && index === 0 ? '' : undefined}
            onclick={() => choose(option)}
          >
            {option.label}
          </Button>
        {/each}
      </div>
    </section>
  {/if}
{/snippet}

<Dialog.Root
  bind:open={() => tracking.open, (open) => (tracking.open = open)}
  onOpenChangeComplete={(open) => {
    if (!open && document.activeElement === document.body) onLostFocus();
  }}
>
  <Dialog.Content bind:ref={content} class="sm:max-w-md">
    {#if item && tracking.view === 'news'}
      <Dialog.Header class="pr-8">
        <Dialog.Title>Alguma novidade?</Dialog.Title>
        <Dialog.Description>{job}{due ? `. ${waitingText(due)}.` : ''}</Dialog.Description>
      </Dialog.Header>
      <div class="space-y-4">
        {@render options('O que aconteceu', newsOptions(item), true)}
        {@render options('Ainda nada', silenceOptions(item, Boolean(due)))}
      </div>
    {:else if item && tracking.view === 'follow-up'}
      <Dialog.Header class="pr-8">
        <Dialog.Title>Pedir retorno</Dialog.Title>
        <Dialog.Description>
          Ajuste a mensagem e envie por onde você se candidatou ou falou com a empresa.
        </Dialog.Description>
      </Dialog.Header>
      <Textarea
        rows={7}
        bind:value={message}
        aria-label="Mensagem para a empresa"
        class="text-base sm:text-sm"
        data-start=""
      />
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Button variant="link" class="h-auto px-0" onclick={() => void changeView('news')}>
          Já tenho uma novidade
        </Button>
        {#if jobUrl}
          <Button
            variant="link"
            class="h-auto px-0"
            href={jobUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir vaga
          </Button>
        {/if}
      </div>
      <Dialog.Footer>
        <Button
          variant={copied ? 'default' : 'outline'}
          disabled={saving}
          onclick={() => register({ followedUp: true })}
        >
          Já pedi retorno
        </Button>
        <Button variant={copied ? 'outline' : 'default'} onclick={() => void copy()}>
          Copiar mensagem
        </Button>
      </Dialog.Footer>
    {:else if item}
      <form class="contents" novalidate onsubmit={saveDate}>
        <Dialog.Header class="pr-8">
          <Dialog.Title>Quando é a entrevista?</Dialog.Title>
          <Dialog.Description>
            {job}. Ela aparece no Início até o dia, e depois perguntamos como foi.
          </Dialog.Description>
        </Dialog.Header>
        <div class="space-y-1.5">
          <Label for="interview-date">Dia e hora</Label>
          <Input
            id="interview-date"
            type="datetime-local"
            bind:value={interviewDate}
            class="text-base sm:text-sm"
            aria-invalid={dateError ? true : undefined}
            aria-describedby={dateError ? 'interview-date-error' : undefined}
            oninput={() => (dateError = '')}
            data-start=""
          />
          {#if dateError}
            <p id="interview-date-error" role="alert" class="text-danger text-[13px]">
              {dateError}
            </p>
          {/if}
        </div>
        <Dialog.Footer>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onclick={() => register({ status: 'interview' })}
          >
            Ainda não sei a data
          </Button>
          <Button type="submit" disabled={saving}>Salvar entrevista</Button>
        </Dialog.Footer>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>
