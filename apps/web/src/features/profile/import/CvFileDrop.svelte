<script lang="ts">
  import { FileUp } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { CV_FILE_TYPES, MAX_CV_FILE_MB } from './read/read-cv-file.js';

  interface Props {
    onPick: (file: File) => void;
    /** A row with a title, for a screen that offers more than the file. */
    title?: string;
  }

  let { onPick, title }: Props = $props();

  let fileInput = $state<HTMLInputElement>();
  let dragging = $state(false);

  function pick(files: FileList | null | undefined) {
    const file = files?.[0];
    if (file) onPick(file);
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

<div
  role="group"
  aria-label="Arquivo do currículo"
  ondragenter={() => (dragging = true)}
  ondragover={() => (dragging = true)}
  ondragleave={() => (dragging = false)}
  ondrop={drop}
  class={[
    'flex rounded-xl border border-dashed transition-colors',
    title
      ? 'flex-wrap items-center gap-x-4 gap-y-3 p-4'
      : 'flex-col items-center gap-3 px-4 py-10 text-center',
    dragging ? 'border-primary bg-primary/5' : title ? 'border-primary bg-card' : 'border-input'
  ]}
>
  <FileUp
    class={title ? 'text-primary size-6 shrink-0' : 'text-muted-foreground size-8'}
    aria-hidden="true"
  />
  {#if title}
    <div class="min-w-40 flex-1">
      <p class="text-foreground text-sm font-semibold">{title}</p>
      <p class="text-muted-foreground mt-0.5 text-sm">
        PDF ou DOCX de até {MAX_CV_FILE_MB} MB.
        <span class="pointer-coarse:hidden">Dá para arrastar até aqui.</span>
      </p>
    </div>
  {/if}
  <Button size="lg" class="px-4" onclick={() => fileInput?.click()}>Escolher arquivo</Button>
  {#if !title}
    <p class="text-muted-foreground text-sm">
      PDF ou DOCX de até {MAX_CV_FILE_MB} MB.
      <span class="pointer-coarse:hidden">Se preferir, arraste o arquivo até aqui.</span>
    </p>
  {/if}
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
