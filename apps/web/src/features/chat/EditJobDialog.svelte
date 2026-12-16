<script lang="ts">
  import { untrack } from 'svelte';
  import { MAX_JOB_TEXT_LENGTH, MIN_JOB_TEXT_LENGTH } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { confirmDialog } from '../../lib/confirm.svelte.js';
  import { registerUnsavedGuard } from '../../lib/unsaved-guard.svelte.js';

  interface Props {
    open: boolean;
    jobText: string;
    /** There is a résumé already, which saving leaves as it is. */
    hasPlan: boolean;
    onSave: (jobText: string) => void;
  }

  let { open = $bindable(), jobText, hasPlan, onSave }: Props = $props();

  let draft = $state('');
  const text = $derived(draft.trim());
  const changed = $derived(text !== jobText.trim());
  const problem = $derived.by(() => {
    if (text.length < MIN_JOB_TEXT_LENGTH) {
      return `Cole pelo menos ${MIN_JOB_TEXT_LENGTH} caracteres da descrição da vaga.`;
    }
    if (text.length > MAX_JOB_TEXT_LENGTH) {
      const format = (value: number) => value.toLocaleString('pt-BR');
      return `O texto tem ${format(text.length)} caracteres; o limite é ${format(MAX_JOB_TEXT_LENGTH)}.`;
    }
    return null;
  });

  // Every opening starts from the stored text.
  $effect(() => {
    if (open) untrack(() => (draft = jobText));
  });

  const discard = {
    title: 'Descartar a edição da vaga?',
    message: 'O texto que você alterou não foi salvo.',
    confirmLabel: 'Descartar',
    cancelLabel: 'Continuar editando',
    variant: 'warning' as const
  };

  $effect(() => {
    if (!open) return;
    return registerUnsavedGuard({ isDirty: () => open && changed, confirm: () => discard });
  });

  async function close() {
    if (changed && !(await confirmDialog.ask(discard))) return;
    open = false;
  }

  function save() {
    if (!changed || problem) return;
    open = false;
    onSave(text);
  }
</script>

<Dialog.Root bind:open={() => open, (next) => (next ? (open = true) : void close())}>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-2xl"
  >
    <Dialog.Header class="pr-8">
      <Dialog.Title>Editar vaga</Dialog.Title>
      <Dialog.Description>
        Corrija ou complete o texto da vaga. A análise e o diagnóstico são refeitos.
        {#if hasPlan}O currículo atual não muda.{/if}
      </Dialog.Description>
    </Dialog.Header>
    <div class="flex min-h-0 flex-col gap-1.5 p-0.5">
      <Textarea
        class="h-[55dvh] min-h-24 shrink resize-none overflow-y-auto text-base leading-relaxed sm:text-sm"
        aria-label="Texto da vaga"
        aria-invalid={problem ? true : undefined}
        aria-describedby="edit-job-status"
        bind:value={draft}
      />
      <p
        id="edit-job-status"
        class={['min-h-5 text-[13px]', problem ? 'text-danger' : 'text-muted-foreground']}
        role="status"
      >
        {problem ?? (changed ? '' : 'Altere o texto para salvar.')}
      </p>
    </div>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => void close()}>Cancelar</Button>
      <Button disabled={!changed || Boolean(problem)} onclick={save}>
        Salvar e analisar de novo
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
