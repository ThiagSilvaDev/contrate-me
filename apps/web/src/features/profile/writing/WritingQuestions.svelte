<script lang="ts">
  import { MAX_WRITING_ANSWER_LENGTH } from '@vitfolio/shared';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import type { WriterQuestion } from './state/bullet-writer.svelte.js';

  /** Optional questions whose answers the next suggestions may use. */
  interface Props {
    questions: WriterQuestion[];
  }

  let { questions }: Props = $props();

  const uid = $props.id();
</script>

<section class="border-border space-y-3 border-t pt-4" aria-labelledby={`${uid}-title`}>
  <div>
    <h3 id={`${uid}-title`} class="section-title">Quer contar mais?</h3>
    <p class="text-muted-foreground text-xs">
      Responda só o que souber e peça novas sugestões. Pode deixar tudo em branco.
    </p>
  </div>
  <ol class="space-y-4">
    {#each questions as question, index (question.question)}
      <li class="space-y-1.5">
        <Label for={`${uid}-${index}`} class="leading-snug">{question.question}</Label>
        {#if question.why}
          <p id={`${uid}-${index}-why`} class="text-muted-foreground text-xs">{question.why}</p>
        {/if}
        <Textarea
          id={`${uid}-${index}`}
          bind:value={question.answer}
          rows={1}
          autosize
          maxlength={MAX_WRITING_ANSWER_LENGTH}
          class="min-h-10"
          placeholder="Sua resposta (opcional)"
          aria-describedby={question.why ? `${uid}-${index}-why` : undefined}
        />
      </li>
    {/each}
  </ol>
</section>
