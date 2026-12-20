<script lang="ts">
  import { ArrowDown, ArrowUp, Briefcase, GraduationCap } from '@lucide/svelte';
  import {
    normalizeSectionOrder,
    RESUME_SECTION_LABELS,
    RESUME_SECTION_PRESETS,
    type ResumeSectionKey
  } from '@contrate-me/shared';
  import * as ToggleGroup from '$lib/components/ui/toggle-group/index.js';

  interface Props {
    order: ResumeSectionKey[];
    onchange: (nextOrder: ResumeSectionKey[]) => void;
    compact?: boolean;
    saving?: boolean;
  }

  let { order, onchange, compact = false, saving = false }: Props = $props();

  const normalizedOrder = $derived(normalizeSectionOrder(order));

  function isSameOrder(a: ResumeSectionKey[], b: ResumeSectionKey[]): boolean {
    return a.length === b.length && a.every((item, idx) => item === b[idx]);
  }

  const activePreset = $derived(
    isSameOrder(normalizedOrder, RESUME_SECTION_PRESETS.professional)
      ? 'professional'
      : isSameOrder(normalizedOrder, RESUME_SECTION_PRESETS.student)
        ? 'student'
        : ''
  );

  function applyPreset(preset: string) {
    if (preset === 'professional') {
      onchange([...RESUME_SECTION_PRESETS.professional]);
    } else if (preset === 'student') {
      onchange([...RESUME_SECTION_PRESETS.student]);
    }
  }

  function moveSection(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= normalizedOrder.length) return;
    const next = [...normalizedOrder];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onchange(next);
  }
</script>

<div class={compact ? 'space-y-2.5' : 'space-y-4'}>
  <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
    <span class="text-foreground text-sm font-medium">Predefinição</span>
    <ToggleGroup.Root
      type="single"
      value={activePreset}
      disabled={saving}
      onValueChange={applyPreset}
      aria-label="Predefinição de ordem das seções"
      class="bg-muted/80 border-border/60 shrink-0 self-start rounded-lg border p-0.5 sm:self-center"
    >
      <ToggleGroup.Item
        value="professional"
        size="sm"
        class="text-muted-foreground hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground h-7.5 gap-1.5 rounded-md! px-2.5 text-[0.8125rem] font-medium shadow-none transition-[background-color,color] duration-150 ease-out data-[state=on]:shadow-2xs"
      >
        <Briefcase class="size-3.5" aria-hidden="true" />
        Padrão Profissional
      </ToggleGroup.Item>
      <ToggleGroup.Item
        value="student"
        size="sm"
        class="text-muted-foreground hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground h-7.5 gap-1.5 rounded-md! px-2.5 text-[0.8125rem] font-medium shadow-none transition-[background-color,color] duration-150 ease-out data-[state=on]:shadow-2xs"
      >
        <GraduationCap class="size-3.5" aria-hidden="true" />
        Estudante / Estágio
      </ToggleGroup.Item>
    </ToggleGroup.Root>
  </div>

  {#if compact}
    <ol class="grid grid-cols-3 gap-1.5">
      {#each normalizedOrder as sectionKey, idx (sectionKey)}
        <li
          class="border-border bg-card flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5"
        >
          <div class="flex min-w-0 items-center gap-2">
            <span
              class="bg-muted text-muted-foreground flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold tabular-nums"
            >
              {idx + 1}
            </span>
            <span class="text-foreground truncate text-xs font-medium">
              {RESUME_SECTION_LABELS[sectionKey]}
            </span>
          </div>

          <div class="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={saving || idx === 0}
              onclick={() => moveSection(idx, -1)}
              aria-label={`Mover ${RESUME_SECTION_LABELS[sectionKey]} para cima`}
              class="border-border bg-muted text-muted-foreground hover:text-foreground inline-flex h-6 w-6 items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ArrowUp class="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={saving || idx === normalizedOrder.length - 1}
              onclick={() => moveSection(idx, 1)}
              aria-label={`Mover ${RESUME_SECTION_LABELS[sectionKey]} para baixo`}
              class="border-border bg-muted text-muted-foreground hover:text-foreground inline-flex h-6 w-6 items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ArrowDown class="h-3.5 w-3.5" />
            </button>
          </div>
        </li>
      {/each}
    </ol>
  {:else}
    <ol class="border-border/75 divide-border/75 divide-y border-y">
      {#each normalizedOrder as sectionKey, idx (sectionKey)}
        <li class="flex items-center justify-between gap-3 py-2.5">
          <div class="flex min-w-0 items-center gap-3">
            <span class="text-muted-foreground w-5 shrink-0 text-xs font-medium tabular-nums">
              {idx + 1}.
            </span>
            <span class="text-foreground truncate text-sm font-medium">
              {RESUME_SECTION_LABELS[sectionKey]}
            </span>
          </div>

          <div class="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={saving || idx === 0}
              onclick={() => moveSection(idx, -1)}
              aria-label={`Mover ${RESUME_SECTION_LABELS[sectionKey]} para cima`}
              class="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-7 items-center justify-center rounded-md transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ArrowUp class="size-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={saving || idx === normalizedOrder.length - 1}
              onclick={() => moveSection(idx, 1)}
              aria-label={`Mover ${RESUME_SECTION_LABELS[sectionKey]} para baixo`}
              class="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-7 items-center justify-center rounded-md transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ArrowDown class="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </li>
      {/each}
    </ol>
  {/if}
</div>
