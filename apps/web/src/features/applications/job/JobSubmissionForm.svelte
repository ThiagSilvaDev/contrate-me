<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { ArrowRight, CircleExclamationPoint, LoaderCircle } from '@lucide/svelte';
  import {
    MAX_JOB_TEXT_LENGTH,
    MIN_JOB_TEXT_LENGTH,
    type DeepSeekModel
  } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import ModelSelector from '../../../components/ui/ModelSelector.svelte';

  interface Props {
    selectedModel: DeepSeekModel;
    compact?: boolean;
    analyzing: boolean;
    manualReason: string | null;
    /** Why analysis can't run yet (missing API key / incomplete profile); null when ready. */
    blockedReason?: string | null;
    analyzePhase?: 'analysis' | 'assessment';
    onModelChange: (model: DeepSeekModel) => void;
    onSubmit: (payload: { jobUrl?: string; rawJobText?: string }) => Promise<void> | void;
    /** Extra options rendered under the job input (the AI skills picker). */
    children?: Snippet;
  }

  let {
    selectedModel,
    compact = false,
    analyzing,
    manualReason,
    blockedReason = null,
    analyzePhase = 'analysis',
    onModelChange,
    onSubmit,
    children
  }: Props = $props();

  let jobInput = $state('');
  let jobInputEl = $state<HTMLTextAreaElement | null>(null);
  let submittedUrl = $state<string | undefined>();

  const trimmedInput = $derived(jobInput.trim());
  const isUrl = $derived(/^https?:\/\/\S+$/i.test(trimmedInput) && URL.canParse(trimmedInput));
  const canSubmit = $derived(
    !analyzing && !blockedReason && (isUrl || trimmedInput.length >= MIN_JOB_TEXT_LENGTH)
  );

  $effect(() => {
    if (manualReason) {
      void tick().then(() => jobInputEl?.focus());
    }
  });

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    if (isUrl) {
      submittedUrl = trimmedInput;
      await onSubmit({ jobUrl: trimmedInput });
    } else {
      await onSubmit({
        jobUrl: manualReason ? submittedUrl : undefined,
        rawJobText: trimmedInput
      });
    }
  }
</script>

<form
  onsubmit={handleSubmit}
  aria-labelledby="job-submission-label"
  class="border-border border-t-primary bg-card overflow-hidden rounded-2xl border border-t-2 shadow-sm"
>
  <div class="from-primary/[0.04] space-y-3 bg-gradient-to-b to-transparent p-5">
    <Label
      id="job-submission-label"
      for="job-input"
      class="font-display text-foreground text-base font-bold tracking-[-0.015em]"
    >
      Cole a descrição ou o link da vaga
    </Label>

    {#if manualReason && !compact}
      <div
        role="status"
        class="border-warning/30 bg-warning/10 text-warning flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-relaxed"
      >
        <CircleExclamationPoint class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>{manualReason} Substitua o link pela descrição completa para continuar.</p>
      </div>
    {/if}

    <Textarea
      bind:ref={jobInputEl}
      id="job-input"
      rows={4}
      maxlength={MAX_JOB_TEXT_LENGTH}
      bind:value={jobInput}
      autosize={!compact}
      disabled={analyzing}
      placeholder="https://empresa.com/vagas/123"
      aria-describedby="job-input-hint"
      class={[
        'bg-background/55 focus-visible:bg-card focus-visible:border-primary transition-[background-color,border-color,box-shadow] duration-150 ease-out',
        compact ? undefined : 'max-h-[420px] overflow-y-auto'
      ]}
    />

    {@render children?.()}

    {#if compact}
      <div class="flex flex-wrap items-center justify-between gap-3 pt-0.5">
        <p id="job-input-hint" class="text-muted-foreground text-sm" aria-live="polite">
          {#if analyzing}
            {analyzePhase === 'analysis' ? 'Analisando vaga…' : 'Comparando a vaga com seu perfil…'}
          {:else if blockedReason}
            {blockedReason}
          {:else if manualReason}
            {manualReason} Substitua o link pela descrição completa.
          {:else}
            A descrição deve ter pelo menos {MIN_JOB_TEXT_LENGTH} caracteres.
          {/if}
        </p>
        <Button type="submit" disabled={!canSubmit} class="gap-2 px-4 font-semibold shadow-xs">
          {#if analyzing}
            <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
            Analisando…
          {:else}
            Analisar
            <ArrowRight class="size-4" aria-hidden="true" />
          {/if}
        </Button>
      </div>
    {:else}
      <div
        class="text-muted-foreground flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs"
      >
        <p id="job-input-hint" aria-live="polite">
          {#if analyzing}
            {analyzePhase === 'analysis'
              ? 'Etapa 1 de 2 · Identificando requisitos e palavras-chave da vaga'
              : 'Etapa 2 de 2 · Cruzando os requisitos com seu perfil'}
          {:else if blockedReason}
            <span class="text-warning font-medium">{blockedReason}</span>
          {:else}
            A descrição deve ter pelo menos {MIN_JOB_TEXT_LENGTH} caracteres.
          {/if}
        </p>
        {#if !isUrl && jobInput.length > 0}
          <span class="tabular-nums">{jobInput.length} / {MAX_JOB_TEXT_LENGTH}</span>
        {/if}
      </div>
    {/if}
  </div>

  {#if !compact}
    <div
      class="border-border bg-muted/35 flex flex-col gap-3 rounded-b-2xl border-t px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
        <Label for="modelSelect" class="text-muted-foreground shrink-0 text-xs">
          Modelo DeepSeek
        </Label>
        <ModelSelector
          id="modelSelect"
          value={selectedModel}
          disabled={analyzing}
          onchange={onModelChange}
          ariaLabel="Modelo DeepSeek"
          class="h-9 w-full max-w-full min-w-0 sm:w-60"
        />
      </div>

      <Button
        type="submit"
        disabled={!canSubmit}
        class="h-10 gap-2 px-4 font-semibold sm:self-center"
      >
        {#if analyzing}
          <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
          {analyzePhase === 'analysis' ? 'Analisando vaga…' : 'Comparando com perfil…'}
        {:else}
          Analisar
          <ArrowRight class="size-4" aria-hidden="true" />
        {/if}
      </Button>
    </div>
  {/if}
</form>
