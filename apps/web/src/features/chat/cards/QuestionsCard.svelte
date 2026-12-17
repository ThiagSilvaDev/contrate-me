<script lang="ts">
  import { Check } from '@lucide/svelte';
  import { MAX_EVIDENCE_ANSWER_LENGTH, type ChatAnswer, type ChatCard } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';

  interface Props {
    card: Extract<ChatCard, { kind: 'questions' }>;
    /** The stored answers of this card's questions, by id. */
    answered: ReadonlyMap<string, string>;
    /** The questions can be answered now; older cards only list them. */
    open: boolean;
    /** The résumé exists: the answers update it instead of starting the draft. */
    hasDraft: boolean;
    busy: boolean;
    /** Text typed so far, by question id. */
    drafts: Record<string, string>;
    onDraft: (questionId: string, text: string) => void;
    onSubmit: (answers: ChatAnswer[]) => void;
  }

  let { card, answered, open, hasDraft, busy, drafts, onDraft, onSubmit }: Props = $props();

  const uid = $props.id();
  const answers = $derived(
    card.questions.flatMap(({ id }) => {
      const answer = (drafts[id] ?? '').trim();
      return answer && !answered.has(id) ? [{ questionId: id, answer }] : [];
    })
  );
  /** An answer already sent, being corrected. */
  let editingId = $state<string | null>(null);
  // While the card still takes answers without a draft, its own button writes the draft.
  const canEdit = $derived(hasDraft || !open);

  function startEdit(id: string) {
    onDraft(id, answered.get(id) ?? '');
    editingId = id;
  }

  function saveEdit(id: string) {
    const answer = (drafts[id] ?? '').trim();
    if (busy || !answer || answer === answered.get(id)) return;
    editingId = null;
    onSubmit([{ questionId: id, answer }]);
  }

  const submitLabel = $derived(
    hasDraft
      ? 'Enviar respostas e atualizar o currículo'
      : answers.length
        ? 'Enviar respostas e continuar'
        : 'Seguir sem responder'
  );
</script>

<form
  class="border-border bg-card space-y-4 rounded-xl border p-4 text-sm"
  data-chat-card="questions"
  onsubmit={(event) => {
    event.preventDefault();
    if (!busy) onSubmit(answers);
  }}
>
  <ol class="space-y-4">
    {#each card.questions as question, index (question.id)}
      {@const done = answered.has(question.id)}
      <li class="flex gap-2">
        <span
          class={[
            'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums',
            done ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'
          ]}
        >
          {#if done}
            <Check class="size-3" aria-hidden="true" />
            <span class="sr-only">Respondida</span>
          {:else}
            {index + 1}
          {/if}
        </span>
        <div class="min-w-0 flex-1">
          <p id={`${uid}-${question.id}`} class="text-foreground">{question.question}</p>
          {#if question.why}
            <p id={`${uid}-${question.id}-why`} class="text-muted-foreground text-xs">
              {question.why}
            </p>
          {/if}
          {#if done && editingId === question.id}
            <Textarea
              class="bg-card mt-2 min-h-10 rounded-lg"
              rows={2}
              autosize
              maxlength={MAX_EVIDENCE_ANSWER_LENGTH}
              aria-labelledby={`${uid}-${question.id}`}
              disabled={busy}
              value={drafts[question.id] ?? ''}
              oninput={(event) => onDraft(question.id, event.currentTarget.value)}
            />
            <div class="mt-2 flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="ghost" onclick={() => (editingId = null)}>Cancelar</Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy ||
                  !drafts[question.id]?.trim() ||
                  drafts[question.id]?.trim() === answered.get(question.id)}
                onclick={() => saveEdit(question.id)}
              >
                {hasDraft ? 'Salvar e atualizar o currículo' : 'Salvar e escrever o rascunho'}
              </Button>
            </div>
          {:else if done}
            <p class="text-muted-foreground mt-1 text-[13px] wrap-break-word whitespace-pre-wrap">
              {answered.get(question.id)}
            </p>
            {#if canEdit}
              <Button
                size="sm"
                variant="ghost"
                class="text-muted-foreground -ml-2 px-2 text-xs"
                aria-label={`Editar resposta: ${question.question}`}
                disabled={busy}
                onclick={() => startEdit(question.id)}
              >
                Editar resposta
              </Button>
            {/if}
          {:else if open}
            <Textarea
              class="bg-card mt-2 min-h-10 rounded-lg"
              rows={1}
              autosize
              maxlength={MAX_EVIDENCE_ANSWER_LENGTH}
              placeholder="Sua resposta (opcional)"
              aria-labelledby={`${uid}-${question.id}`}
              aria-describedby={question.why ? `${uid}-${question.id}-why` : undefined}
              disabled={busy}
              value={drafts[question.id] ?? ''}
              oninput={(event) => onDraft(question.id, event.currentTarget.value)}
            />
          {/if}
        </div>
      </li>
    {/each}
  </ol>
  {#if open}
    <div class="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
      <p class="text-muted-foreground min-w-40 flex-1 text-xs">
        Responda só o que for verdade. O que ficar em branco é ignorado.
      </p>
      <Button
        type="submit"
        variant={answers.length ? 'default' : 'outline'}
        disabled={busy || (hasDraft && !answers.length)}
      >
        {submitLabel}
      </Button>
    </div>
  {/if}
</form>
