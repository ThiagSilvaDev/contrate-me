<script lang="ts">
  import { ArrowDown, ArrowUp, Briefcase, GraduationCap } from '@lucide/svelte';
  import {
    normalizeSectionOrder,
    RESUME_SECTION_LABELS,
    RESUME_SECTION_PRESETS,
    type ResumeSectionKey
  } from '@contrate-me/shared';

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

  const isProfessionalPreset = $derived(
    isSameOrder(normalizedOrder, RESUME_SECTION_PRESETS.professional)
  );
  const isStudentPreset = $derived(isSameOrder(normalizedOrder, RESUME_SECTION_PRESETS.student));

  function moveSection(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= normalizedOrder.length) return;
    const next = [...normalizedOrder];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onchange(next);
  }
</script>

<div class={compact ? 'space-y-2.5' : 'space-y-3'}>
  <div class="flex flex-wrap items-center gap-2">
    <span class="text-muted-foreground text-[11px] font-medium">Presets:</span>
    <button
      type="button"
      disabled={saving}
      onclick={() => onchange([...RESUME_SECTION_PRESETS.professional])}
      class={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
        isProfessionalPreset
          ? 'border-primary/25 bg-primary/10 text-primary'
          : 'border-border bg-card text-muted-foreground hover:bg-muted'
      }`}
    >
      <Briefcase class="h-3.5 w-3.5" />
      Padrão Profissional
    </button>
    <button
      type="button"
      disabled={saving}
      onclick={() => onchange([...RESUME_SECTION_PRESETS.student])}
      class={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
        isStudentPreset
          ? 'border-primary/25 bg-primary/10 text-primary'
          : 'border-border bg-card text-muted-foreground hover:bg-muted'
      }`}
    >
      <GraduationCap class="h-3.5 w-3.5" />
      Estudante / Estágio
    </button>
  </div>

  <ol class={compact ? 'grid grid-cols-3 gap-1.5' : 'grid grid-cols-2 gap-2'}>
    {#each normalizedOrder as sectionKey, idx (sectionKey)}
      <li
        class={`border-border bg-card flex items-center justify-between gap-2 rounded-xl border ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        }`}
      >
        <div class="flex min-w-0 items-center gap-2">
          <span
            class="bg-muted text-muted-foreground flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-semibold"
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
            class="border-border bg-muted text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-6 w-6 items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowUp class="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={saving || idx === normalizedOrder.length - 1}
            onclick={() => moveSection(idx, 1)}
            aria-label={`Mover ${RESUME_SECTION_LABELS[sectionKey]} para baixo`}
            class="border-border bg-muted text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-6 w-6 items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowDown class="h-3.5 w-3.5" />
          </button>
        </div>
      </li>
    {/each}
  </ol>
</div>
