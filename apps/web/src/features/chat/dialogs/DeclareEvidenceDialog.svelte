<script lang="ts">
  import { untrack } from 'svelte';
  import { MAX_EVIDENCE_ANSWER_LENGTH } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';

  /** Tells the app about experience with a requirement that the diagnosis missed. */
  interface Props {
    open: boolean;
    requirement: string;
    /** What the user said before about the same requirement. */
    answer: string;
    hasPlan: boolean;
    disabled: boolean;
    onSave: (answer: string) => void;
  }

  let { open = $bindable(), requirement, answer, hasPlan, disabled, onSave }: Props = $props();

  let draft = $state('');
  const text = $derived(draft.trim());

  $effect(() => {
    if (open) untrack(() => (draft = answer));
  });
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header class="pr-8">
      <Dialog.Title>Qual é a sua experiência com “{requirement}”?</Dialog.Title>
      <Dialog.Description>
        Conte onde usou, por quanto tempo e o que resultou. Escreva só o que for verdade.
        {hasPlan
          ? 'A IA atualiza este currículo com a sua resposta.'
          : 'A sua resposta entra no rascunho.'}
        A aderência só muda quando isso estiver no Perfil mestre.
      </Dialog.Description>
    </Dialog.Header>
    <Textarea
      bind:value={draft}
      rows={4}
      autosize
      maxlength={MAX_EVIDENCE_ANSWER_LENGTH}
      aria-label="Sua experiência"
      placeholder="Ex.: usei por 2 anos na Empresa X para…"
    />
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>Cancelar</Button>
      <Button
        disabled={disabled || !text || text === answer.trim()}
        onclick={() => {
          open = false;
          onSave(text);
        }}
      >
        {hasPlan ? 'Enviar e atualizar o currículo' : 'Enviar'}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
