<script lang="ts">
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import { ChevronDown, LoaderCircle, Sparkles, Undo2 } from '@lucide/svelte';
  import {
    NO_REFINEMENT_CHANGES_NOTE,
    type DeepSeekModel,
    type TailoringPlan
  } from '@contrate-me/shared';
  import ModelSelector from '../../../components/ui/ModelSelector.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import type { PlanChange } from './plan-changes.js';

  export interface AssistantSuggestion {
    label: string;
    instruction: string;
  }

  interface Props {
    selectedModel: DeepSeekModel;
    refining: boolean;
    draft: string;
    suggestions: AssistantSuggestion[];
    refinementHistory: TailoringPlan['refinementHistory'];
    /** What the last refinement changed; null when there is nothing to show. */
    lastChanges: PlanChange[] | null;
    onModelChange: (model: DeepSeekModel) => void;
    onRefine: (instruction: string) => Promise<boolean>;
    onJumpTo: (targetId: string) => void;
    /** Set when the last refinement can be reverted to the plan saved right before it. */
    onUndo?: () => void;
  }

  let {
    selectedModel,
    refining,
    draft = $bindable(''),
    suggestions,
    refinementHistory,
    lastChanges,
    onModelChange,
    onRefine,
    onJumpTo,
    onUndo
  }: Props = $props();

  let container: HTMLElement | undefined = $state();
  let field: HTMLTextAreaElement | null = $state(null);

  const lastEntry = $derived(refinementHistory.at(-1));
  const earlierEntries = $derived(refinementHistory.slice(0, -1).reverse());

  /** Brings the assistant into view and puts the cursor in the instruction. */
  export function focus() {
    container?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(field.value.length, field.value.length);
    });
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (await onRefine(draft)) draft = '';
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      (event.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
    }
  }
</script>

<section
  bind:this={container}
  aria-labelledby="assistant-title"
  class="border-primary/25 bg-card scroll-mt-4 rounded-2xl border shadow-xs"
>
  <header class="border-primary/15 bg-primary/5 rounded-t-2xl border-b px-4 py-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 id="assistant-title" class="text-primary flex items-center gap-2 text-sm font-semibold">
        <Sparkles class="size-4" aria-hidden="true" />
        Assistente de IA
      </h2>
      <ModelSelector
        value={selectedModel}
        disabled={refining}
        onchange={onModelChange}
        ariaLabel="Modelo DeepSeek para ajustes"
        class="border-primary/25 bg-card text-foreground rounded-lg border px-2 py-0.5 text-xs font-medium"
      />
    </div>
    <p class="text-muted-foreground mt-1 text-xs">Usa só fatos do seu currículo base.</p>
  </header>

  <form onsubmit={handleSubmit} class="space-y-2.5 p-4">
    <label for="assistant-instruction" class="sr-only">Instrução para a IA</label>
    <Textarea
      id="assistant-instruction"
      bind:ref={field}
      bind:value={draft}
      disabled={refining}
      rows={3}
      onkeydown={handleKeydown}
      placeholder="Ex.: Deixe o resumo com no máximo 2 linhas e destaque Docker na primeira experiência."
      class="min-h-20 resize-y rounded-xl text-sm"
    />
    <div class="flex items-center justify-between gap-2">
      <span class="text-muted-foreground hidden text-[11px] sm:inline">Ctrl+Enter para aplicar</span
      >
      <Button
        type="submit"
        size="sm"
        disabled={refining || draft.trim().length < 3}
        class="ml-auto rounded-xl px-4 text-xs font-semibold"
      >
        {#if refining}
          <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
          Aplicando…
        {:else}
          <Sparkles class="size-3.5" aria-hidden="true" />
          Aplicar ajuste
        {/if}
      </Button>
    </div>

    {#if suggestions.length}
      <div>
        <p class="text-muted-foreground mb-1 text-[11px] font-medium">Sugestões</p>
        <ul class="flex flex-col gap-1">
          {#each suggestions as suggestion (suggestion.instruction)}
            <li>
              <button
                type="button"
                disabled={refining}
                onclick={() => {
                  draft = suggestion.instruction;
                  focus();
                }}
                title={suggestion.instruction}
                class="border-border hover:border-primary/40 hover:bg-primary/5 w-full truncate rounded-lg border px-2.5 py-1 text-left text-xs transition disabled:opacity-50"
              >
                {suggestion.label}
              </button>
            </li>
          {/each}
        </ul>
      </div>
    {/if}
  </form>

  {#if lastEntry}
    <div class="border-border space-y-2 border-t px-4 py-3" role="status" aria-live="polite">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs font-semibold">
            {lastEntry.note === NO_REFINEMENT_CHANGES_NOTE ? 'Nenhuma mudança' : 'Último ajuste'}
          </p>
          <p class="text-muted-foreground line-clamp-2 text-xs" title={lastEntry.instruction}>
            “{lastEntry.instruction}”
          </p>
        </div>
        {#if onUndo}
          <Button
            variant="outline"
            size="sm"
            onclick={onUndo}
            disabled={refining}
            class="h-7 shrink-0 rounded-lg text-xs"
          >
            <Undo2 class="size-3.5" aria-hidden="true" />
            Desfazer
          </Button>
        {/if}
      </div>
      <p class="text-primary text-xs">{lastEntry.note}</p>
      {#if lastChanges?.length}
        <Collapsible.Root class="group/changes">
          <Collapsible.Trigger
            class="text-muted-foreground hover:text-foreground flex min-h-6 cursor-pointer items-center gap-1 text-xs"
          >
            <ChevronDown
              class="size-3.5 transition-transform group-data-[state=open]/changes:rotate-180"
              aria-hidden="true"
            />
            {lastChanges.length}
            {lastChanges.length === 1 ? 'item alterado' : 'itens alterados'}
          </Collapsible.Trigger>
          <Collapsible.Content>
            <ul class="space-y-0.5 pt-1" aria-label="Itens alterados">
              {#each lastChanges as change (change.itemId)}
                <li>
                  <button
                    type="button"
                    onclick={() => onJumpTo(change.targetId)}
                    class="text-foreground hover:text-primary flex w-full items-start gap-1.5 text-left text-xs hover:underline"
                  >
                    <span class="bg-primary mt-1.5 size-1.5 shrink-0 rounded-full"></span>
                    <span class="min-w-0 wrap-anywhere">{change.label}</span>
                  </button>
                </li>
              {/each}
            </ul>
          </Collapsible.Content>
        </Collapsible.Root>
      {/if}
    </div>
  {/if}

  {#if earlierEntries.length}
    <Collapsible.Root class="group/history border-border border-t px-4 py-2 text-xs">
      <Collapsible.Trigger
        class="text-muted-foreground flex min-h-7 w-full cursor-pointer items-center gap-1.5 text-left"
      >
        <ChevronDown
          class="size-3.5 transition-transform group-data-[state=open]/history:rotate-180"
          aria-hidden="true"
        />
        Ajustes anteriores ({earlierEntries.length})
      </Collapsible.Trigger>
      <Collapsible.Content>
        <ul class="space-y-1.5 pb-1">
          {#each earlierEntries as entry, index (index)}
            <li>
              <p class="line-clamp-2">“{entry.instruction}”</p>
              <p class="text-muted-foreground">{entry.note}</p>
            </li>
          {/each}
        </ul>
      </Collapsible.Content>
    </Collapsible.Root>
  {/if}
</section>
