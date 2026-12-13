<script lang="ts">
  import { ChevronDown } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { lintBullets, type BulletProposal } from '@contrate-me/shared';
  import ReviewBulletRow from '../ReviewBulletRow.svelte';
  import { useReviewAssist } from './review-assist.svelte.js';
  import { bulletNeedsReview } from './review-metrics.js';

  interface Props {
    bullets: BulletProposal[];
    /** Record name used in assistant instructions, e.g. "Backend Dev · Fintech". */
    recordLabel: string;
  }

  let { bullets = $bindable(), recordLabel }: Props = $props();

  const assist = useReviewAssist();
  let expanded = $state(false);
  // A bullet stays listed once shown, so restoring its text while editing does not hide it.
  const pinned = new SvelteSet<string>();

  const showAll = $derived(expanded || (assist?.showAll ?? true));
  const listed = $derived(
    bullets.map(
      (bullet) =>
        showAll ||
        pinned.has(bullet.id) ||
        bulletNeedsReview(bullet) ||
        Boolean(assist?.changed(bullet.id))
    )
  );
  const warnings = $derived(lintBullets(bullets));
  const hiddenCount = $derived(listed.filter((shown) => !shown).length);

  $effect(() => {
    bullets.forEach((bullet, index) => {
      if (listed[index] && !showAll) pinned.add(bullet.id);
    });
  });

  // Returning to the changes view starts from the changes again.
  let lastShowAll = assist?.showAll;
  $effect(() => {
    const current = assist?.showAll;
    if (current === lastShowAll) return;
    lastShowAll = current;
    if (!current) {
      untrack(() => {
        expanded = false;
        pinned.clear();
      });
    }
  });
</script>

{#if bullets.length}
  <div class="mt-1.5 space-y-0.5">
    {#each bullets as _, index (bullets[index].id)}
      {#if listed[index]}
        <ReviewBulletRow
          bind:bullet={bullets[index]}
          {recordLabel}
          warnings={warnings.filter(({ itemId }) => itemId === bullets[index].id)}
        />
      {/if}
    {/each}
    {#if hiddenCount > 0}
      <button
        type="button"
        onclick={() => (expanded = true)}
        class="text-muted-foreground hover:text-foreground ml-7 inline-flex min-h-7 items-center gap-1 text-xs transition"
      >
        <ChevronDown class="size-3.5" aria-hidden="true" />
        {hiddenCount}
        {hiddenCount === 1 ? 'bullet sem alteração' : 'bullets sem alteração'}
      </button>
    {/if}
  </div>
{/if}
