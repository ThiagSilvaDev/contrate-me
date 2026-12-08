<script lang="ts">
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { tick } from 'svelte';
  import { Check, GripVertical, Wrench } from '@lucide/svelte';
  import { resolveSkillSelection, type SkillCategoryProposal } from '@contrate-me/shared';
  import {
    getCategoryAvailableSkills,
    isSkillSelected,
    moveCategorySkill,
    toggleCategorySkillList
  } from './review-metrics.js';
  import ReviewSection from './ReviewSection.svelte';

  interface Props {
    skillCategories: SkillCategoryProposal[];
  }

  let { skillCategories = $bindable() }: Props = $props();

  const includedCount = $derived(
    skillCategories.filter((c) => c.included && resolveSkillSelection(c).length > 0).length
  );

  // Selected skills come first in getCategoryAvailableSkills, so their index there is
  // their position in the résumé.
  let dragged = $state<{ categoryId: string; index: number } | null>(null);
  let dragOver = $state<{ categoryId: string; index: number } | null>(null);
  let list: HTMLElement | undefined = $state();

  async function move(cat: SkillCategoryProposal, from: number, to: number, refocus = false) {
    cat.finalSkills = moveCategorySkill(cat, from, to);
    if (!refocus) return;
    await tick();
    list
      ?.querySelector<HTMLButtonElement>(`[data-skill="${CSS.escape(`${cat.id}:${to}`)}"]`)
      ?.focus();
  }

  function handleKeydown(event: KeyboardEvent, cat: SkillCategoryProposal, index: number) {
    if (!event.altKey) return;
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    void move(cat, index, index + step, true);
  }

  function handleDrop(event: DragEvent, cat: SkillCategoryProposal, index: number) {
    event.preventDefault();
    if (dragged?.categoryId === cat.id) void move(cat, dragged.index, index);
    dragged = null;
    dragOver = null;
  }

  const isAt = (
    target: { categoryId: string; index: number } | null,
    categoryId: string,
    index: number
  ) => target?.categoryId === categoryId && target.index === index;
</script>

<ReviewSection
  id="review-skills"
  title="Habilidades Técnicas"
  icon={Wrench}
  count={`${includedCount}/${skillCategories.length}`}
  highlightIds={skillCategories.map(({ id }) => id)}
>
  {#if skillCategories.length === 0}
    <p class="text-muted-foreground text-xs">Nenhuma categoria de habilidades no plano.</p>
  {:else}
    <ul class="divide-border divide-y" bind:this={list}>
      {#each skillCategories as cat (cat.id)}
        {@const selectedCount = cat.included ? resolveSkillSelection(cat).length : 0}
        {@const availableSkills = getCategoryAvailableSkills(cat)}
        <li
          class={[
            'grid gap-x-4 gap-y-2 py-3 transition-opacity first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]',
            !cat.included && 'opacity-60'
          ]}
        >
          <label class="flex min-w-0 cursor-pointer items-start gap-2.5 sm:pt-1">
            <Checkbox bind:checked={cat.included} class="mt-0.5" />
            <span class="min-w-0">
              <span class="text-foreground block text-sm font-medium wrap-break-word"
                >{cat.name}</span
              >
              <span class="text-muted-foreground block text-xs tabular-nums">
                {selectedCount}
                {selectedCount === 1 ? 'selecionada' : 'selecionadas'}
              </span>
            </span>
          </label>

          {#if cat.included}
            {#if availableSkills.length > 0}
              <div class="flex flex-wrap gap-1.5 pl-6.5 sm:pl-0">
                {#each availableSkills as skill, index (skill)}
                  {@const active = isSkillSelected(cat, skill)}
                  {@const sortable = active && selectedCount > 1}
                  <button
                    type="button"
                    data-skill={`${cat.id}:${index}`}
                    draggable={sortable}
                    ondragstart={(event) => {
                      if (!sortable) return;
                      dragged = { categoryId: cat.id, index };
                      if (event.dataTransfer) {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', skill);
                      }
                    }}
                    ondragover={(event) => {
                      if (!active || dragged?.categoryId !== cat.id) return;
                      event.preventDefault();
                      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
                      if (!isAt(dragOver, cat.id, index)) dragOver = { categoryId: cat.id, index };
                    }}
                    ondrop={(event) => handleDrop(event, cat, index)}
                    ondragend={() => {
                      dragged = null;
                      dragOver = null;
                    }}
                    onkeydown={(event) => sortable && handleKeydown(event, cat, index)}
                    onclick={() => (cat.finalSkills = toggleCategorySkillList(cat, skill))}
                    aria-pressed={active}
                    aria-keyshortcuts={sortable ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined}
                    title={active
                      ? `${index + 1}ª no currículo. Clique para ocultar nesta vaga; arraste ou use Alt + setas para reordenar.`
                      : 'Clique para incluir esta habilidade nesta vaga'}
                    class={[
                      'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition',
                      active
                        ? 'border-primary/30 bg-primary/10 text-foreground hover:bg-primary/15'
                        : 'border-border text-muted-foreground hover:text-foreground border-dashed line-through',
                      sortable && 'cursor-grab active:cursor-grabbing',
                      isAt(dragged, cat.id, index) && 'opacity-50',
                      isAt(dragOver, cat.id, index) &&
                        !isAt(dragged, cat.id, index) &&
                        'border-primary ring-primary ring-1'
                    ]}
                  >
                    {#if sortable}
                      <GripVertical class="text-muted-foreground size-3" aria-hidden="true" />
                    {/if}
                    {#if active}
                      <Check class="text-primary size-3" aria-hidden="true" />
                    {/if}
                    {skill}
                  </button>
                {/each}
              </div>
            {:else}
              <p class="text-muted-foreground pl-6.5 text-xs sm:pt-1 sm:pl-0">
                Nenhuma habilidade cadastrada nesta categoria.
              </p>
            {/if}
          {:else}
            <p class="text-muted-foreground pl-6.5 text-xs sm:pt-1 sm:pl-0">
              Categoria oculta nesta vaga.
            </p>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</ReviewSection>
