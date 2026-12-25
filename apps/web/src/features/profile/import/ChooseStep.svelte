<script lang="ts">
  import { ShieldCheck } from '@lucide/svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import CvFileDrop from './CvFileDrop.svelte';
  import { fieldId } from './review/review-sections.js';
  import type { CvImport } from './state/cv-import.svelte.js';

  interface Props {
    flow: CvImport;
    onCancel: () => void;
    cancelLabel: string;
  }

  let { flow, onCancel, cancelLabel }: Props = $props();

  const PROMISES = [
    'Você revisa tudo antes de salvar no perfil.',
    'O arquivo não sai do seu dispositivo: só o texto dele é enviado, e não fica guardado.',
    'Contatos como e-mail, telefone e links são tirados do texto antes de ele ir para a IA.'
  ];
</script>

<div class="space-y-5">
  {#if flow.problem}
    <ErrorAlert
      title={flow.problem.title}
      message={flow.problem.message}
      onRetry={flow.problem.canRetry ? () => void flow.retry() : undefined}
    />
  {/if}

  {#if flow.mode === 'file'}
    <CvFileDrop onPick={(file) => void flow.chooseFile(file)} />
  {:else}
    <form
      novalidate
      class="space-y-3"
      onsubmit={(event) => {
        event.preventDefault();
        void flow.submitText();
      }}
    >
      <Label for={fieldId('text')}>Texto do currículo</Label>
      <Textarea
        id={fieldId('text')}
        bind:value={flow.text}
        rows={12}
        class="max-h-[60vh]"
        placeholder="Copie o texto do seu currículo e cole aqui."
        oninput={() => (flow.textError = '')}
        aria-invalid={flow.textError ? 'true' : undefined}
        aria-describedby={flow.textError ? `${fieldId('text')}-error` : undefined}
      />
      {#if flow.textError}
        <p id={`${fieldId('text')}-error`} class="text-danger text-xs">{flow.textError}</p>
      {/if}
      <Button type="submit" size="lg" class="px-4">Organizar meu currículo</Button>
    </form>
  {/if}

  <ul class="text-muted-foreground space-y-1.5 text-sm">
    {#each PROMISES as promise (promise)}
      <li class="flex items-start gap-2">
        <ShieldCheck class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {promise}
      </li>
    {/each}
  </ul>

  <div class="flex flex-wrap items-center gap-2">
    <Button variant="outline" onclick={() => flow.setMode(flow.mode === 'file' ? 'paste' : 'file')}>
      {flow.mode === 'file' ? 'Colar o texto' : 'Escolher um arquivo'}
    </Button>
    <Button variant="ghost" onclick={onCancel}>{cancelLabel}</Button>
  </div>
</div>
