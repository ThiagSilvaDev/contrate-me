<script lang="ts">
  import { Button } from '$lib/components/ui/button/index.js';
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import * as ToggleGroup from '$lib/components/ui/toggle-group/index.js';
  import { tick } from 'svelte';
  import { Check, Plus, RotateCcw, Wrench, X } from '@lucide/svelte';
  import { resolveSkillSelection, type SkillCategoryProposal } from '@contrate-me/shared';
  import { reviewItemId } from '../fit/fit-evidence.js';
  import { useReviewAssist } from './review-assist.svelte.js';
  import {
    getCategoryAvailableSkills,
    getCategoryHiddenSkills,
    hasSkillCategoryAiChange,
    moveCategorySkill,
    sameSkillList,
    toggleCategorySkillList
  } from './review-metrics.js';
  import ReviewSection from './ReviewSection.svelte';

  interface Props {
    skillCategories: SkillCategoryProposal[];
  }

  let { skillCategories = $bindable() }: Props = $props();

  const assist = useReviewAssist();
  const includedCount = $derived(
    skillCategories.filter((c) => c.included && resolveSkillSelection(c).length > 0).length
  );
  const anySortable = $derived(
    skillCategories.some((cat) => cat.included && resolveSkillSelection(cat).length > 1)
  );

  // Selected skills stay in exact résumé order; hidden ones live in a separate strip below.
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

  function applyVersion(cat: SkillCategoryProposal, version: string) {
    if (version === 'proposed') {
      cat.finalSkills = [...cat.proposedSkills];
    } else if (version === 'original') {
      cat.finalSkills = [...cat.originalSkills];
    }
  }

  function includeAll(cat: SkillCategoryProposal) {
    cat.finalSkills = getCategoryAvailableSkills(cat);
  }

  const isAt = (
    target: { categoryId: string; index: number } | null,
    categoryId: string,
    index: number
  ) => target?.categoryId === categoryId && target.index === index;

  const versionItemClass =
    'h-auto min-h-6 rounded-md px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-transparent';
</script>

<ReviewSection
  id="review-skills"
  title="Habilidades Técnicas"
  icon={Wrench}
  count={`${includedCount}/${skillCategories.length}`}
  highlightIds={skillCategories.map(({ id }) => id)}
>
  {#snippet actions()}
    {#if anySortable}
      <span class="text-muted-foreground text-xs">Arraste para ordenar</span>
    {/if}
  {/snippet}

  {#if skillCategories.length === 0}
    <p class="text-muted-foreground text-xs">Nenhuma categoria de habilidades no plano.</p>
  {:else}
    <ul class="divide-border divide-y" bind:this={list}>
      {#each skillCategories as cat (cat.id)}
        {@const selectedSkills = resolveSkillSelection(cat)}
        {@const hiddenSkills = getCategoryHiddenSkills(cat)}
        {@const availableCount = selectedSkills.length + hiddenSkills.length}
        {@const hasAiChange = hasSkillCategoryAiChange(cat)}
        {@const matchesProposed = sameSkillList(selectedSkills, cat.proposedSkills)}
        {@const matchesOriginal = sameSkillList(selectedSkills, cat.originalSkills)}
        {@const selectedVersion = matchesProposed ? 'proposed' : matchesOriginal ? 'original' : ''}
        {@const customEdited = hasAiChange && !matchesProposed && !matchesOriginal}
        {@const changedByAi = assist?.changed(cat.id) ?? false}
        <li
          id={reviewItemId(cat.id)}
          class={[
            'scroll-mt-24 py-3.5 transition-opacity duration-150 ease-out first:pt-1 last:pb-0',
            !cat.included && 'opacity-60',
            changedByAi && 'bg-primary/5 ring-primary/25 -mx-2 rounded-lg px-2 ring-1'
          ]}
        >
          <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <label class="flex min-w-0 cursor-pointer items-center gap-2.5">
              <Checkbox bind:checked={cat.included} />
              <span class="text-foreground text-sm font-semibold wrap-break-word">{cat.name}</span>
              {#if cat.included && availableCount > 0}
                <span class="text-muted-foreground text-xs tabular-nums">
                  {hiddenSkills.length > 0
                    ? `${selectedSkills.length}/${availableCount}`
                    : selectedSkills.length}
                </span>
              {/if}
            </label>

            {#if !cat.included}
              <span class="text-muted-foreground text-xs">Oculta</span>
            {:else if hasAiChange}
              <div class="flex items-center gap-1.5 pl-6.5 sm:pl-0">
                {#if customEdited}
                  <span class="text-primary text-xs font-medium">Editado</span>
                {/if}
                <ToggleGroup.Root
                  type="single"
                  size="sm"
                  spacing={0.5}
                  aria-label={`Versão das habilidades de ${cat.name}`}
                  bind:value={() => selectedVersion, (next) => applyVersion(cat, next as string)}
                  class="border-border bg-muted/80 rounded-lg border p-0.5"
                >
                  <ToggleGroup.Item
                    value="proposed"
                    class={`${versionItemClass} data-[state=on]:bg-success/12 data-[state=on]:text-success`}
                  >
                    {#if matchesProposed}
                      <Check class="h-3 w-3" aria-hidden="true" />
                    {/if}
                    Sugestão
                  </ToggleGroup.Item>
                  <ToggleGroup.Item
                    value="original"
                    class={`${versionItemClass} data-[state=on]:bg-foreground/[0.08] data-[state=on]:text-foreground`}
                  >
                    Original
                  </ToggleGroup.Item>
                </ToggleGroup.Root>
              </div>
            {:else if !matchesOriginal && cat.originalSkills.length > 0}
              <Button
                variant="outline"
                size="xs"
                onclick={() => applyVersion(cat, 'original')}
                class="bg-card text-muted-foreground hover:text-foreground text-[11px]"
              >
                <RotateCcw aria-hidden="true" />
                Restaurar original
              </Button>
            {/if}
          </div>

          {#if cat.included}
            {#if cat.reason}
              <p class="text-primary mt-1 pl-6.5 text-xs">{cat.reason}</p>
            {/if}

            <div class="mt-2.5 space-y-2 pl-6.5">
              {#if selectedSkills.length > 0}
                {@const sortable = selectedSkills.length > 1}
                <ul
                  class="flex flex-wrap items-center gap-1.5"
                  aria-label={`Habilidades incluídas em ${cat.name}`}
                >
                  {#each selectedSkills as skill, index (skill)}
                    {@const isDragged = isAt(dragged, cat.id, index)}
                    {@const isDropTarget = isAt(dragOver, cat.id, index) && !isDragged}
                    {@const dropBefore = isDropTarget && dragged !== null && dragged.index > index}
                    {@const dropAfter = isDropTarget && dragged !== null && dragged.index < index}
                    <li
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
                        if (dragged?.categoryId !== cat.id) return;
                        event.preventDefault();
                        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
                        if (!isAt(dragOver, cat.id, index))
                          dragOver = { categoryId: cat.id, index };
                      }}
                      ondrop={(event) => handleDrop(event, cat, index)}
                      ondragend={() => {
                        dragged = null;
                        dragOver = null;
                      }}
                      title={`${index + 1}ª no currículo.${sortable ? ' Arraste para reordenar.' : ''}`}
                      class={[
                        'border-border bg-muted/65 text-foreground hover:border-foreground/20 hover:bg-muted relative inline-flex h-7 max-w-full items-center rounded-md border text-xs transition-[background-color,border-color,opacity,transform] duration-150 ease-out',
                        sortable && 'cursor-grab active:cursor-grabbing',
                        isDragged && 'scale-[0.98] opacity-40'
                      ]}
                    >
                      {#if dropBefore}
                        <span
                          aria-hidden="true"
                          class="bg-primary pointer-events-none absolute top-0.5 bottom-0.5 -left-1 w-0.5 rounded-full"
                        ></span>
                      {/if}
                      <span class="min-w-0 truncate pr-1 pl-2.5 font-medium select-none">
                        {skill}
                      </span>
                      <button
                        type="button"
                        data-skill={`${cat.id}:${index}`}
                        onclick={() => (cat.finalSkills = toggleCategorySkillList(cat, skill))}
                        onkeydown={(event) => sortable && handleKeydown(event, cat, index)}
                        aria-label={`Ocultar ${skill} de ${cat.name} nesta vaga`}
                        aria-keyshortcuts={sortable ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined}
                        title={sortable
                          ? `Ocultar ${skill}. Use Alt + setas para reordenar.`
                          : `Ocultar ${skill} nesta vaga`}
                        class="text-muted-foreground/60 hover:bg-foreground/10 hover:text-foreground mr-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-sm transition-[background-color,color] duration-150"
                      >
                        <X class="size-3" aria-hidden="true" />
                      </button>
                      {#if dropAfter}
                        <span
                          aria-hidden="true"
                          class="bg-primary pointer-events-none absolute top-0.5 -right-1 bottom-0.5 w-0.5 rounded-full"
                        ></span>
                      {/if}
                    </li>
                  {/each}
                </ul>
              {:else if availableCount > 0}
                <p class="text-muted-foreground text-xs">
                  Nenhuma habilidade selecionada. Esta categoria não aparecerá no currículo.
                </p>
              {:else}
                <p class="text-muted-foreground text-xs">
                  Nenhuma habilidade cadastrada nesta categoria.
                </p>
              {/if}

              {#if hiddenSkills.length > 0}
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="text-muted-foreground mr-0.5 text-xs">Ocultas</span>
                  {#each hiddenSkills as skill (skill)}
                    <button
                      type="button"
                      onclick={() => (cat.finalSkills = toggleCategorySkillList(cat, skill))}
                      title="Clique para incluir esta habilidade nesta vaga"
                      class="border-border text-muted-foreground hover:border-foreground/30 hover:bg-muted/50 hover:text-foreground inline-flex h-6.5 max-w-full items-center gap-1 rounded-md border border-dashed px-2 text-xs transition-[background-color,border-color,color] duration-150 ease-out"
                    >
                      <Plus class="size-3 shrink-0" aria-hidden="true" />
                      <span class="truncate">{skill}</span>
                    </button>
                  {/each}
                  {#if hiddenSkills.length > 1}
                    <button
                      type="button"
                      onclick={() => includeAll(cat)}
                      class="text-muted-foreground hover:text-primary ml-1 text-xs font-medium transition-colors duration-150"
                    >
                      Incluir todas
                    </button>
                  {/if}
                </div>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</ReviewSection>
