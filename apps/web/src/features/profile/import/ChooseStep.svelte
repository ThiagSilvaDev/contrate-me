<script lang="ts">
  import { FileUp, ShieldCheck } from '@lucide/svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { CV_FILE_TYPES, MAX_CV_FILE_MB } from './read/read-cv-file.js';
  import { fieldId } from './review/review-sections.js';
  import type { CvImport } from './state/cv-import.svelte.js';

  interface Props {
    flow: CvImport;
    onCancel: () => void;
    cancelLabel: string;
  }

  let { flow, onCancel, cancelLabel }: Props = $props();

  let fileInput = $state<HTMLInputElement>();
  let dragging = $state(false);

  const PROMISES = [
    'Você revisa tudo antes de salvar no perfil.',
    'O arquivo não sai do seu dispositivo: só o texto dele é enviado, e não fica guardado.',
    'Contatos como e-mail, telefone e links são tirados do texto antes de ele ir para a IA.'
  ];

  function pick(files: FileList | null | undefined) {
    const file = files?.[0];
    if (file) void flow.chooseFile(file);
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    pick(event.dataTransfer?.files);
  }
</script>

<!-- A file dropped beside the area would open in the browser and close the app. -->
<svelte:window
  ondragover={(event) => event.preventDefault()}
  ondrop={(event) => event.preventDefault()}
/>

<div class="space-y-5">
  {#if flow.problem}
    <ErrorAlert
      title={flow.problem.title}
      message={flow.problem.message}
      onRetry={flow.problem.canRetry ? () => void flow.retry() : undefined}
    />
  {/if}

  {#if flow.mode === 'file'}
    <div
      role="group"
      aria-label="Arquivo do currículo"
      ondragenter={() => (dragging = true)}
      ondragover={() => (dragging = true)}
      ondragleave={() => (dragging = false)}
      ondrop={drop}
      class={`flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center transition-colors ${
        dragging ? 'border-primary bg-primary/5' : 'border-input'
      }`}
    >
      <FileUp class="text-muted-foreground size-8" aria-hidden="true" />
      <Button size="lg" class="px-4" onclick={() => fileInput?.click()}>Escolher arquivo</Button>
      <p class="text-muted-foreground text-sm">
        PDF ou DOCX de até {MAX_CV_FILE_MB} MB. Se preferir, arraste o arquivo até aqui.
      </p>
      <input
        bind:this={fileInput}
        type="file"
        accept={CV_FILE_TYPES}
        class="hidden"
        aria-label="Arquivo do currículo"
        onchange={(event) => {
          const input = event.currentTarget;
          pick(input.files);
          // Choosing the same file again must count as a choice.
          input.value = '';
        }}
      />
    </div>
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
