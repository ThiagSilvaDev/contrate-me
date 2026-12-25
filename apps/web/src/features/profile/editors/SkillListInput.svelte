<script lang="ts">
  import { Button } from '$lib/components/ui/button/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { tick, type Snippet } from 'svelte';
  import { ArrowLeft, ArrowRight, CodeXml, GripVertical, Plus, X } from '@lucide/svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { MAX_SKILL_LENGTH, normalizeLookupKey, type SkillCategory } from '@vitfolio/shared';

  interface Props {
    skills: string[];
    draft: string;
    otherSkillCategories: readonly SkillCategory[];
    nameField?: Snippet;
  }

  let {
    skills = $bindable(),
    draft = $bindable(),
    otherSkillCategories,
    nameField
  }: Props = $props();
  let input = $state<HTMLInputElement | null>(null);
  let pastedConflicts = $state<string[]>([]);
  let error = $state('');
  let draggedIndex = $state<number | null>(null);
  let dragOverIndex = $state<number | null>(null);
  /** The skill whose arrows are showing: moving without dragging, by click or keyboard. */
  let movingIndex = $state<number | null>(null);
  let moveNotice = $state('');
  let list = $state<HTMLUListElement | null>(null);
  const inputId = $props.id();

  const selectedKeys = $derived(new Set(skills.map(normalizeLookupKey)));
  const draftKey = $derived(normalizeLookupKey(draft));
  const catalog = $derived(
    otherSkillCategories.flatMap(({ name, skills }) =>
      skills.map((label) => ({ label, category: name, key: normalizeLookupKey(label) }))
    )
  );
  const otherCategorySkills = $derived(
    catalog.filter(
      (entry, index) =>
        !selectedKeys.has(entry.key) && catalog.findIndex(({ key }) => key === entry.key) === index
    )
  );
  const draftConflict = $derived(otherCategorySkills.find(({ key }) => key === draftKey));

  function addSkills(values: string[]) {
    const labels = values.map((label) => label.trim()).filter(Boolean);
    if (labels.some((label) => label.length > MAX_SKILL_LENGTH)) {
      error = `Cada habilidade deve ter até ${MAX_SKILL_LENGTH} caracteres.`;
      return;
    }
    error = '';
    const known = new SvelteSet(selectedKeys);
    const additions: string[] = [];
    const conflicts = [...pastedConflicts];
    for (const label of labels) {
      const key = normalizeLookupKey(label);
      if (known.has(key)) continue;
      known.add(key);
      const existing = otherCategorySkills.find((option) => option.key === key);
      if (!existing) {
        additions.push(label);
      } else if (!conflicts.includes(key)) {
        conflicts.push(key);
      }
    }
    skills = [...skills, ...additions];
    movingIndex = null;
    pastedConflicts = conflicts;
    draft = '';
    input?.focus();
  }

  function handlePaste(event: ClipboardEvent) {
    const text = event.clipboardData?.getData('text') ?? '';
    if (!/[,;\r\n]/.test(text)) return;
    event.preventDefault();
    addSkills(text.split(/[,;\r\n]+/));
  }

  function removeSkill(index: number) {
    skills = skills.filter((_, itemIndex) => itemIndex !== index);
    movingIndex = null;
  }

  function moveSkill(fromIndex: number, toIndex: number) {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= skills.length ||
      toIndex >= skills.length
    ) {
      return;
    }
    const next = [...skills];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    skills = next;
  }

  function toggleMoving(index: number) {
    movingIndex = movingIndex === index ? null : index;
  }

  async function moveChosen(step: -1 | 1) {
    if (movingIndex === null) return;
    const target = movingIndex + step;
    if (target < 0 || target >= skills.length) return;
    moveSkill(movingIndex, target);
    movingIndex = target;
    moveNotice = `${skills[target]}: posição ${target + 1} de ${skills.length}`;
    // The chip is drawn again in its new place: keep the keyboard on the same arrow.
    await tick();
    const arrows = list?.children[target]?.querySelectorAll<HTMLButtonElement>('[data-move]') ?? [];
    const same = [...arrows].find(
      (arrow) => arrow.dataset.move === (step < 0 ? 'before' : 'after') && !arrow.disabled
    );
    (same ?? [...arrows].find((arrow) => !arrow.disabled))?.focus();
  }

  function handleDragStart(event: DragEvent, index: number) {
    movingIndex = null;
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
      moveSkill(draggedIndex, targetIndex);
    }
    draggedIndex = null;
    dragOverIndex = null;
  }

  function handleDragEnd() {
    draggedIndex = null;
    dragOverIndex = null;
  }
</script>

<div class="space-y-3">
  <div class={nameField ? 'grid grid-cols-1 gap-3 sm:grid-cols-2' : ''}>
    {#if nameField}
      {@render nameField()}
    {/if}

    <div class="space-y-1.5">
      <label
        for={inputId}
        class="text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium"
      >
        <CodeXml class="text-muted-foreground h-3.5 w-3.5" aria-hidden="true" />
        Habilidades
      </label>
      <div class="flex gap-2">
        <Input
          id={inputId}
          bind:ref={input}
          bind:value={draft}
          maxlength={MAX_SKILL_LENGTH}
          aria-describedby={inputId + '-hint'}
          placeholder="Ex.: Node.js"
          onpaste={handlePaste}
          onkeydown={(event) => {
            if (event.key !== 'Enter' || event.isComposing) return;
            event.preventDefault();
            if (!draftConflict) addSkills([draft]);
          }}
          class="min-w-0 flex-1"
        />
        <Button
          variant="outline"
          onclick={() => addSkills([draft])}
          disabled={!draftKey || Boolean(draftConflict)}
        >
          <Plus aria-hidden="true" />
          Adicionar
        </Button>
      </div>
    </div>
  </div>

  <p id={inputId + '-hint'} class="text-muted-foreground text-xs">
    Use Enter para adicionar ou cole uma lista separada por vírgulas, ponto e vírgula ou quebras de
    linha.
  </p>
  {#if error}
    <p role="alert" class="text-danger text-xs">{error}</p>
  {/if}

  {#if skills.length}
    <div class="space-y-1.5">
      <ul bind:this={list} class="flex flex-wrap gap-1.5" aria-label="Habilidades da categoria">
        {#each skills as skill, index (`${skill}-${index}`)}
          <li
            draggable={skills.length > 1}
            ondragstart={(event) => handleDragStart(event, index)}
            ondragover={(event) => handleDragOver(event, index)}
            ondrop={(event) => handleDrop(event, index)}
            ondragend={handleDragEnd}
            class={`inline-flex max-w-full items-center gap-1 rounded-lg border px-2 py-0.5 text-xs transition ${
              draggedIndex === index
                ? 'border-primary/25 bg-primary/10 text-primary opacity-50'
                : dragOverIndex === index || movingIndex === index
                  ? 'border-primary bg-primary/10 text-primary ring-primary ring-1'
                  : 'border-border bg-muted text-muted-foreground'
            } ${skills.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
          >
            {#if skills.length > 1}
              <!-- Not a real button: Firefox does not start a drag from one. -->
              <span
                role="button"
                tabindex="0"
                onclick={() => toggleMoving(index)}
                onkeydown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  toggleMoving(index);
                }}
                aria-pressed={movingIndex === index}
                aria-label={`Mover habilidade ${skill}`}
                title="Arraste ou clique para mover"
                class="hover:bg-foreground/10 -ml-1 grid size-6 shrink-0 place-items-center rounded"
              >
                <GripVertical class="size-3.5" aria-hidden="true" />
              </span>
            {/if}
            <span class="text-foreground break-all">{skill}</span>
            {#if movingIndex === index}
              <button
                type="button"
                data-move="before"
                onclick={() => void moveChosen(-1)}
                disabled={index === 0}
                aria-label={`Mover ${skill} para antes`}
                class="hover:bg-primary/15 text-primary grid size-6 shrink-0 place-items-center rounded disabled:opacity-40"
              >
                <ArrowLeft class="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-move="after"
                onclick={() => void moveChosen(1)}
                disabled={index === skills.length - 1}
                aria-label={`Mover ${skill} para depois`}
                class="hover:bg-primary/15 text-primary grid size-6 shrink-0 place-items-center rounded disabled:opacity-40"
              >
                <ArrowRight class="size-3.5" aria-hidden="true" />
              </button>
            {/if}
            <button
              type="button"
              onclick={() => removeSkill(index)}
              aria-label={`Remover habilidade ${skill}`}
              class="hover:bg-danger/15 hover:text-danger -mr-1 grid size-6 shrink-0 place-items-center rounded"
            >
              <X class="size-3.5" aria-hidden="true" />
            </button>
          </li>
        {/each}
      </ul>
      {#if skills.length > 1}
        <p class="text-muted-foreground text-xs">
          Para mudar a ordem,
          <span class="pointer-coarse:hidden">arraste ou clique na alça</span>
          <span class="pointer-fine:hidden">toque na alça</span>
          de uma habilidade e use as setas.
        </p>
        <p class="sr-only" role="status">{moveNotice}</p>
      {/if}
    </div>
  {/if}

  {#each otherCategorySkills.filter(({ key }) => key === draftKey || pastedConflicts.includes(key)) as option (option.key)}
    <div
      class="bg-warning/10 text-warning border-warning/25 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-xs dark:border"
    >
      <span
        >{option.label} já está em {catalog
          .filter(({ key }) => key === option.key)
          .map(({ category }) => category)
          .join(', ')}.</span
      >
    </div>
  {/each}
</div>
