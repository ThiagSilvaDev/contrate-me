<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Sparkles, type FileText } from '@lucide/svelte';
  import { useReviewAssist } from './review-assist.svelte.js';

  interface Props {
    id: string;
    title: string;
    icon: typeof FileText;
    /** Short status next to the title, e.g. "2/3". */
    count?: string;
    badge?: Snippet;
    actions?: Snippet;
    /** Plan items whose AI change marks the whole section (summary, skills, selections). */
    highlightIds?: string[];
    children: Snippet;
  }

  let {
    id,
    title,
    icon: Icon,
    count,
    badge,
    actions,
    highlightIds = [],
    children
  }: Props = $props();

  const assist = useReviewAssist();
  const changed = $derived(Boolean(assist && highlightIds.some((item) => assist.changed(item))));
</script>

<section
  {id}
  aria-labelledby={`${id}-title`}
  class={['scroll-mt-6 px-4 py-4 sm:px-5', changed && 'bg-primary/5']}
>
  <header class="group/section mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
    <div class="flex min-w-0 items-center gap-2">
      <Icon class="text-primary size-4 shrink-0" aria-hidden="true" />
      <h3 id={`${id}-title`} class="text-foreground text-sm font-semibold">{title}</h3>
      {#if count}
        <span
          class="bg-muted text-muted-foreground rounded-full px-1.5 text-[11px] leading-5 font-semibold tabular-nums"
        >
          {count}
        </span>
      {/if}
      {@render badge?.()}
      {#if changed}
        <span class="bg-primary/10 text-primary rounded px-1.5 text-[11px] font-medium">
          Alterado pela IA
        </span>
      {/if}
    </div>
    {#if actions || assist}
      <div class="flex flex-wrap items-center gap-1.5">
        {@render actions?.()}
        {#if assist}
          <button
            type="button"
            onclick={() => assist.ask(`Na seção "${title}", `)}
            aria-label={`Pedir à IA um ajuste em ${title}`}
            title={`Pedir à IA um ajuste em ${title}`}
            class="text-primary hover:bg-primary/10 inline-flex size-7 items-center justify-center rounded-md opacity-0 transition group-focus-within/section:opacity-100 group-hover/section:opacity-100 focus-visible:opacity-100"
          >
            <Sparkles class="size-3.5" aria-hidden="true" />
          </button>
        {/if}
      </div>
    {/if}
  </header>
  {@render children()}
</section>
