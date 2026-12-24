<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { Sparkles } from '@lucide/svelte';
  import { MAX_WRITING_NOTES_LENGTH } from '@vitfolio/shared';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import BulletSuggestionItem from './BulletSuggestionItem.svelte';
  import WritingQuestions from './WritingQuestions.svelte';
  import { reportTypedText } from './state/typed-text.js';
  import {
    BulletWriter,
    type WritableBullet,
    type WritingContext
  } from './state/bullet-writer.svelte.js';

  /** The "Melhorar com IA" button of an editor and the panel it opens. */
  interface Props {
    context: WritingContext;
    bullets: readonly WritableBullet[];
    onAdd: (text: string) => void;
  }

  let { context, bullets, onAdd }: Props = $props();

  const uid = $props.id();
  let notesField = $state<HTMLTextAreaElement | null>(null);
  let results = $state<HTMLElement | null>(null);

  const writer = new BulletWriter({
    context: () => context,
    bullets: () => bullets,
    add: (text) => onAdd(text),
    focusNotes: () => notesField?.focus()
  });
  const waiting = $derived(writer.suggestions.length);
  const hasBullets = $derived(bullets.some(({ content }) => content.trim()));
  const done = $derived(writer.answered && !waiting && writer.used > 0);

  /** What the results say when there is nothing to review. */
  const outcome = $derived.by(() => {
    if (writer.error || !writer.answered || waiting) return '';
    if (writer.used === 1) return 'Pronto! A mudança já está no editor. Falta só salvar por lá.';
    if (writer.used) {
      return `Pronto! As ${writer.used} mudanças já estão no editor. Falta só salvar por lá.`;
    }
    return 'Nada para revisar agora. Conte mais um pouco ou responda a uma pergunta, e a IA tenta de novo.';
  });
  const status = $derived(
    writer.loading
      ? 'A IA está escrevendo as sugestões…'
      : waiting && !writer.error
        ? `${waiting} ${waiting === 1 ? 'sugestão' : 'sugestões'} para revisar.`
        : outcome
  );

  /** The results take the focus, because the button that was pressed leaves the page. */
  async function focusResults() {
    await tick();
    results?.focus();
  }

  async function ask() {
    const answer = writer.ask();
    if (writer.loading) await focusResults();
    await answer;
  }

  function acceptAll() {
    writer.acceptAll();
    void focusResults();
  }

  function cancel() {
    writer.cancel();
    void focusResults();
  }

  const forgetTypedText = reportTypedText(() => writer.hasTypedText);
  onMount(() => () => {
    writer.close();
    forgetTypedText();
  });
</script>

<div class="flex min-w-0 flex-col items-end gap-1">
  <Button
    variant="outline"
    size="sm"
    disabled={writer.blockedReason !== null}
    aria-describedby={writer.blockedReason ? `${uid}-blocked` : undefined}
    onclick={() => writer.openPanel()}
  >
    <Sparkles class="size-3.5" aria-hidden="true" />
    Melhorar com IA
  </Button>
  {#if writer.blockedReason}
    <p id={`${uid}-blocked`} class="text-muted-foreground max-w-80 text-right text-xs">
      {writer.blockedReason}
    </p>
  {/if}
</div>

<Dialog.Root bind:open={() => writer.open, (open) => (open ? writer.openPanel() : writer.close())}>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-2xl"
  >
    <Dialog.Header class="pr-8">
      <Dialog.Title>Melhorar com IA</Dialog.Title>
      <Dialog.Description>
        Conte do seu jeito e a IA ajuda a escrever. Ela usa só o que está aqui e o que você contar.
      </Dialog.Description>
    </Dialog.Header>

    <!-- The negative margin keeps focus rings from being cut by the scroll area. -->
    <div class="-mx-4 min-h-0 space-y-5 overflow-y-auto px-4 py-1">
      <div class="space-y-1.5">
        <Label for={`${uid}-notes`} class="leading-snug">
          Conte com suas palavras o que você fez{hasBullets ? ' (opcional)' : ''}
        </Label>
        <Textarea
          id={`${uid}-notes`}
          bind:ref={notesField}
          bind:value={writer.notes}
          rows={3}
          autosize
          maxlength={MAX_WRITING_NOTES_LENGTH}
          disabled={writer.loading}
          placeholder="Ex.: cuidava da agenda da equipe, respondia clientes, montei uma planilha para organizar os pedidos…"
          aria-invalid={writer.notesError ? 'true' : undefined}
          aria-describedby={writer.notesError ? `${uid}-error ${uid}-hint` : `${uid}-hint`}
          oninput={() => (writer.notesError = '')}
        />
        {#if writer.notesError}
          <p id={`${uid}-error`} class="text-danger text-xs" role="alert">{writer.notesError}</p>
        {/if}
        <p id={`${uid}-hint`} class="text-muted-foreground text-xs">
          Não se preocupe com a escrita: pode ser um rascunho ou uma lista solta.
        </p>
      </div>

      <p class="sr-only" role="status">{status}</p>

      <section
        bind:this={results}
        tabindex="-1"
        aria-label="Sugestões da IA"
        aria-busy={writer.loading}
        class="space-y-3 outline-none focus-visible:outline-none"
      >
        {#if writer.loading}
          <p class="text-shimmer text-sm" aria-hidden="true">A IA está escrevendo as sugestões…</p>
          <div class="space-y-3" aria-hidden="true">
            <Skeleton class="h-28 w-full rounded-xl" />
            <Skeleton class="h-28 w-full rounded-xl" />
          </div>
        {:else}
          {#if writer.error}
            <ErrorAlert
              title="Não foi possível sugerir melhorias."
              message={writer.error.message}
              onRetry={writer.error.retryable ? () => void ask() : undefined}
            />
          {/if}
          {#if waiting}
            <div>
              <h3 class="section-title">Sugestões</h3>
              <p class="text-muted-foreground text-xs">
                Use, ajuste o texto ou descarte. Confira se tudo é verdade.
              </p>
            </div>
            <ul class="space-y-3">
              {#each writer.suggestions as suggestion, index (suggestion.id)}
                <BulletSuggestionItem
                  {suggestion}
                  position={index + 1}
                  onUse={() => {
                    if (writer.accept(suggestion)) void focusResults();
                  }}
                  onDiscard={() => {
                    writer.discard(suggestion);
                    void focusResults();
                  }}
                />
              {/each}
            </ul>
          {:else if outcome}
            <p class="text-foreground text-sm">{outcome}</p>
          {/if}
        {/if}
      </section>

      {#if writer.questions.length && !writer.loading}
        <WritingQuestions questions={writer.questions} />
      {/if}
    </div>

    <Dialog.Footer>
      {#if writer.loading}
        <Button variant="outline" onclick={cancel}>Parar</Button>
      {:else if waiting}
        <Button variant="outline" onclick={() => void ask()}>Pedir novas sugestões</Button>
        <Button onclick={acceptAll}>
          {waiting === 1 ? 'Usar a sugestão' : `Usar todas (${waiting})`}
        </Button>
      {:else if done}
        <Button variant="outline" onclick={() => void ask()}>Pedir novas sugestões</Button>
        <Button onclick={() => writer.close()}>Voltar ao editor</Button>
      {:else}
        <Button variant="outline" onclick={() => writer.close()}>Voltar ao editor</Button>
        <Button onclick={() => void ask()}>
          <Sparkles class="size-4" aria-hidden="true" />
          {writer.answered ? 'Pedir novas sugestões' : 'Sugerir melhorias'}
        </Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
