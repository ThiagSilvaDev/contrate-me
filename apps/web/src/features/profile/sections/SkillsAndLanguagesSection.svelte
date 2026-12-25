<script lang="ts">
  import IconButton from '$lib/components/composed/IconButton.svelte';
  import {
    ArrowDown,
    ArrowUp,
    GripVertical,
    Languages,
    Move,
    Pencil,
    Plus,
    Trash
  } from '@lucide/svelte';
  import type { FullProfile } from '@vitfolio/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import ProfileSectionShell from '../editors/ProfileSectionShell.svelte';

  type SkillCategoryItem = FullProfile['skillCategories'][number];
  type LanguageItem = FullProfile['languages'][number];

  interface Props {
    skillCategories: FullProfile['skillCategories'];
    languages: FullProfile['languages'];
    reorderingCategories?: boolean;
    onAddSkillCategory: () => void;
    onEditSkillCategory: (cat: SkillCategoryItem) => void;
    onDeleteSkillCategory: (cat: SkillCategoryItem) => void;
    onReorderSkillCategories: (nextOrder: SkillCategoryItem[]) => void;
    onAddLanguage: () => void;
    onEditLanguage: (lang: LanguageItem) => void;
    onDeleteLanguage: (lang: LanguageItem) => void;
  }

  let {
    skillCategories,
    languages,
    reorderingCategories = false,
    onAddSkillCategory,
    onEditSkillCategory,
    onDeleteSkillCategory,
    onReorderSkillCategories,
    onAddLanguage,
    onEditLanguage,
    onDeleteLanguage
  }: Props = $props();

  const totalSkills = $derived(
    skillCategories.reduce((total, category) => total + category.skills.length, 0)
  );
  const canReorder = $derived(!reorderingCategories && skillCategories.length > 1);

  function plural(count: number, singular: string, pluralForm: string) {
    return `${count} ${count === 1 ? singular : pluralForm}`;
  }

  let draggedIndex = $state<number | null>(null);
  let dragOverIndex = $state<number | null>(null);

  function moveCategory(fromIndex: number, toIndex: number) {
    if (
      reorderingCategories ||
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= skillCategories.length ||
      toIndex >= skillCategories.length
    ) {
      return;
    }
    const next = [...skillCategories];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    onReorderSkillCategories(next);
  }

  function handleDragStart(event: DragEvent, index: number) {
    if (reorderingCategories || skillCategories.length <= 1) return;
    draggedIndex = index;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  function handleDragOver(event: DragEvent, index: number) {
    if (draggedIndex === null) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (dragOverIndex !== index) {
      dragOverIndex = index;
    }
  }

  function handleDrop(event: DragEvent, targetIndex: number) {
    event.preventDefault();
    if (draggedIndex !== null) {
      moveCategory(draggedIndex, targetIndex);
    }
    draggedIndex = null;
    dragOverIndex = null;
  }

  function handleDragEnd() {
    draggedIndex = null;
    dragOverIndex = null;
  }
</script>

<ProfileSectionShell
  id="section-skills"
  title="Habilidades"
  subtitle="Tecnologias, ferramentas, competências agrupadas por categoria e idiomas."
  count={skillCategories.length + languages.length}
  addLabel="Adicionar categoria"
  onAdd={onAddSkillCategory}
  isEmpty={skillCategories.length === 0}
  emptyTitle="Nenhuma categoria de habilidades cadastrada ainda."
  emptyDescription="Agrupe suas tecnologias e competências por categoria (ex.: Backend, Frontend, Cloud)."
>
  {#if skillCategories.length > 0}
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
      <p class="text-muted-foreground tabular-nums">
        {plural(skillCategories.length, 'categoria', 'categorias')} ·
        {plural(totalSkills, 'habilidade', 'habilidades')}
      </p>
      {#if skillCategories.length > 1}
        <p class="text-muted-foreground flex items-center gap-1.5">
          <Move class="size-3.5 shrink-0" aria-hidden="true" />
          <span>
            <span class="pointer-coarse:hidden">Arraste as linhas ou use as setas</span>
            <span class="pointer-fine:hidden">Use as setas</span>
            para ordenar as categorias no currículo.
          </span>
        </p>
      {/if}
    </div>

    <ul class="divide-border divide-y" aria-label="Categorias de habilidades">
      {#each skillCategories as cat, index (cat.id)}
        {@const name = cat.name || 'Categoria sem nome'}
        <li
          draggable={canReorder}
          ondragstart={(event) => handleDragStart(event, index)}
          ondragover={(event) => handleDragOver(event, index)}
          ondrop={(event) => handleDrop(event, index)}
          ondragend={handleDragEnd}
          class={[
            'grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 py-4 transition first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto]',
            draggedIndex === index && 'opacity-50',
            dragOverIndex === index &&
              draggedIndex !== index &&
              'shadow-[inset_0_2px_0_var(--color-primary)]',
            canReorder && 'cursor-grab active:cursor-grabbing'
          ]}
        >
          <div class="flex min-h-7 min-w-0 items-center gap-2">
            {#if skillCategories.length > 1}
              <GripVertical
                class="text-muted-foreground hidden size-4 shrink-0 sm:block"
                aria-hidden="true"
              />
            {/if}
            <h3 class="text-foreground truncate text-sm font-semibold" title={name}>{name}</h3>
            <Badge variant="secondary" class="tabular-nums">{cat.skills.length}</Badge>
          </div>

          <div class="col-span-full min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:py-0.5">
            {#if cat.skills.length > 0}
              <ul class="flex flex-wrap gap-1.5" aria-label={`Habilidades de ${name}`}>
                {#each cat.skills as skill, idx (`${skill}-${idx}`)}
                  <li
                    class="border-border bg-muted/60 text-foreground max-w-full rounded-md border px-2 py-0.5 text-xs wrap-break-word"
                  >
                    {skill}
                  </li>
                {/each}
              </ul>
            {:else}
              <Button
                variant="ghost"
                size="sm"
                onclick={() => onEditSkillCategory(cat)}
                class="text-muted-foreground -ml-2.5"
              >
                <Plus aria-hidden="true" />
                Adicionar habilidades
              </Button>
            {/if}
          </div>

          <div class="col-start-2 row-start-1 flex shrink-0 items-center sm:col-start-3">
            {#if skillCategories.length > 1}
              <IconButton
                variant="ghost"
                size="icon-sm"
                class="text-muted-foreground"
                disabled={reorderingCategories || index === 0}
                onclick={() => moveCategory(index, index - 1)}
                aria-label={`Mover categoria ${name} para antes`}
                label="Mover para antes"
              >
                <ArrowUp aria-hidden="true" />
              </IconButton>
              <IconButton
                variant="ghost"
                size="icon-sm"
                class="text-muted-foreground"
                disabled={reorderingCategories || index === skillCategories.length - 1}
                onclick={() => moveCategory(index, index + 1)}
                aria-label={`Mover categoria ${name} para depois`}
                label="Mover para depois"
              >
                <ArrowDown aria-hidden="true" />
              </IconButton>
              <span class="bg-border mx-1 h-4 w-px" aria-hidden="true"></span>
            {/if}
            <IconButton
              variant="ghost"
              size="icon-sm"
              class="text-muted-foreground hover:text-primary"
              onclick={() => onEditSkillCategory(cat)}
              aria-label={`Editar categoria ${name}`}
              label="Editar categoria"
            >
              <Pencil aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="ghost"
              size="icon-sm"
              class="text-muted-foreground hover:bg-danger/10 hover:text-danger dark:hover:bg-danger/10"
              onclick={() => onDeleteSkillCategory(cat)}
              aria-label={`Remover categoria ${name}`}
              label="Remover categoria"
            >
              <Trash aria-hidden="true" />
            </IconButton>
          </div>
        </li>
      {/each}
    </ul>
  {/if}

  <section aria-labelledby="skills-languages-title" class="border-border space-y-3 border-t pt-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <Languages class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          <h3 id="skills-languages-title" class="text-foreground text-sm font-semibold">Idiomas</h3>
          <Badge variant="secondary" class="tabular-nums">{languages.length}</Badge>
        </div>
        <p class="text-muted-foreground mt-0.5 text-xs">
          Exibidos junto às habilidades no currículo.
        </p>
      </div>
      <Button variant="outline" size="sm" onclick={onAddLanguage}>
        <Plus aria-hidden="true" />
        Adicionar idioma
      </Button>
    </div>

    {#if languages.length > 0}
      <ul class="divide-border divide-y" aria-label="Idiomas">
        {#each languages as lang (lang.id)}
          {@const name = lang.name || 'Idioma'}
          <li class="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
            <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span class="text-foreground truncate text-sm font-medium">{name}</span>
              {#if lang.proficiency}
                <Badge variant="outline" class="text-muted-foreground max-w-full truncate">
                  {lang.proficiency}
                </Badge>
              {:else}
                <span class="text-muted-foreground text-xs italic">Nível não informado</span>
              {/if}
            </div>
            <div class="flex shrink-0 items-center">
              <IconButton
                variant="ghost"
                size="icon-sm"
                class="text-muted-foreground hover:text-primary"
                onclick={() => onEditLanguage(lang)}
                aria-label={`Editar idioma ${name}`}
                label="Editar idioma"
              >
                <Pencil aria-hidden="true" />
              </IconButton>
              <IconButton
                variant="ghost"
                size="icon-sm"
                class="text-muted-foreground hover:bg-danger/10 hover:text-danger dark:hover:bg-danger/10"
                onclick={() => onDeleteLanguage(lang)}
                aria-label={`Remover idioma ${name}`}
                label="Remover idioma"
              >
                <Trash aria-hidden="true" />
              </IconButton>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="border-border bg-muted/40 rounded-xl border border-dashed p-4 text-center">
        <p class="text-foreground text-xs font-medium">Nenhum idioma cadastrado ainda.</p>
        <p class="text-muted-foreground mt-0.5 text-xs">
          Informe idiomas e níveis de proficiência (ex.: Inglês — Avançado C1).
        </p>
      </div>
    {/if}
  </section>
</ProfileSectionShell>
