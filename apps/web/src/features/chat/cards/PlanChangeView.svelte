<script lang="ts">
  import { ChevronDown, Minus, Plus } from '@lucide/svelte';
  import { HIDDEN, type PlanChange } from '@contrate-me/shared';
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import { wordDiff } from '../word-diff.js';

  /**
   * What one change did to the résumé: only the words that differ are marked. Used by
   * the change card and by the comparison of two versions.
   */
  interface Props {
    change: PlanChange;
  }

  let { change }: Props = $props();

  const names = $derived([
    ...(change.removed ?? []).map((name) => ({ name, entered: false })),
    ...(change.added ?? []).map((name) => ({ name, entered: true }))
  ]);
  const isText = $derived(['headline', 'summary', 'bullet'].includes(change.scope));
  const left = $derived(isText && change.after === HIDDEN);
  const cameBack = $derived(isText && change.before === HIDDEN);
  const parts = $derived(
    isText && !left && !cameBack ? wordDiff(change.before, change.after) : null
  );
  /** Orders and inclusions read as a sentence; their "before" adds nothing. */
  const sentence = $derived.by(() => {
    if (change.scope === 'record') {
      return change.after === 'Oculta' ? 'Saiu do currículo.' : 'Entrou no currículo.';
    }
    if (change.scope !== 'order') return null;
    return change.itemId === 'sectionOrder' ? `Nova ordem: ${change.after}` : `${change.after}.`;
  });
</script>

<div class="space-y-2 text-sm leading-relaxed">
  {#if sentence}
    <p class="text-foreground wrap-anywhere">{sentence}</p>
  {:else if names.length}
    <ul class="flex flex-wrap gap-x-4 gap-y-1">
      {#each names as { name, entered }, index (index)}
        {@const Icon = entered ? Plus : Minus}
        <li
          class={[
            'flex min-w-0 items-start gap-1',
            entered ? 'text-foreground' : 'text-muted-foreground'
          ]}
        >
          <Icon
            class={['mt-1 size-3.5 shrink-0', entered ? 'text-success' : 'text-danger']}
            aria-hidden="true"
          />
          <span class="min-w-0 wrap-anywhere">
            <span class="sr-only">{entered ? 'Adicionado:' : 'Removido:'}</span>
            {name}
          </span>
        </li>
      {/each}
    </ul>
  {:else if left || cameBack}
    <p class="text-muted-foreground text-xs">
      {left ? 'Saiu do currículo:' : 'Entrou no currículo:'}
    </p>
    <p class={['wrap-anywhere', left ? 'text-muted-foreground' : 'text-foreground']}>
      {left ? change.before : change.after}
    </p>
  {:else if parts}
    <p class="text-foreground wrap-anywhere">
      {#each parts as part, index (index)}
        {index ? ' ' : ''}
        {#if part.kind === 'removed'}
          <del class="text-muted-foreground decoration-danger/70"
            ><span class="sr-only">Removido: </span>{part.text}</del
          >
        {:else if part.kind === 'added'}
          <ins class="bg-success/12 rounded-sm px-0.5 no-underline"
            ><span class="sr-only">Adicionado: </span>{part.text}</ins
          >
        {:else}
          {part.text}
        {/if}
      {/each}
    </p>
  {:else}
    <dl class="space-y-1.5">
      {#if change.before}
        <div>
          <dt class="text-muted-foreground text-xs">Antes</dt>
          <dd class="text-muted-foreground wrap-anywhere">{change.before}</dd>
        </div>
      {/if}
      <div>
        <dt class="text-muted-foreground text-xs">Agora</dt>
        <dd class="text-foreground wrap-anywhere">{change.after}</dd>
      </div>
    </dl>
  {/if}

  {#if change.reason}
    <p class="text-muted-foreground text-[13px] wrap-anywhere">
      <span class="text-foreground font-medium">Por quê:</span>
      {change.reason}
    </p>
  {/if}

  {#if change.sources?.length}
    <Collapsible.Root>
      <Collapsible.Trigger
        class="group text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex min-h-6 items-center gap-1 rounded-sm text-[13px] outline-none focus-visible:ring-2"
      >
        De onde veio ({change.sources.length})
        <ChevronDown
          class="size-3.5 transition-transform group-data-[state=open]:rotate-180"
          aria-hidden="true"
        />
      </Collapsible.Trigger>
      <Collapsible.Content>
        <ul class="border-border mt-1 space-y-2 border-l pl-3">
          {#each change.sources as source, index (index)}
            <li class="text-[13px] wrap-anywhere">
              <p class="text-foreground font-medium">{source.label}</p>
              {#if source.text !== source.label}
                <p class="text-muted-foreground">{source.text}</p>
              {/if}
            </li>
          {/each}
        </ul>
      </Collapsible.Content>
    </Collapsible.Root>
  {/if}
</div>
