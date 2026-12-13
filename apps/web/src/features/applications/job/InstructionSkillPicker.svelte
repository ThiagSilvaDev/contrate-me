<script lang="ts">
  import {
    MAX_INSTRUCTION_SKILLS_PER_APPLICATION,
    type InstructionSkill
  } from '@contrate-me/shared';
  import {
    INSTRUCTION_SKILL_SELECTION_LIMIT_MESSAGE,
    toggleInstructionSkillSelection
  } from './instruction-skill-selection.js';
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';

  interface Props {
    skills: InstructionSkill[];
    selected: string[];
    disabled?: boolean;
    onchange: (selected: string[]) => void;
  }

  let { skills, selected, disabled = false, onchange }: Props = $props();

  let limitWarning = $state(false);
  const activeCount = $derived(skills.filter((skill) => skill.enabled).length);

  function toggle(id: string, checked: boolean) {
    const next = toggleInstructionSkillSelection(selected, id, checked);
    limitWarning = next.blocked;
    onchange(next.selected);
  }
</script>

<fieldset class="space-y-2" {disabled}>
  <div class="flex flex-wrap items-baseline justify-between gap-2">
    <legend class="text-foreground text-sm font-medium">Skills de IA</legend>
    <span class="text-muted-foreground text-xs tabular-nums">
      {selected.length} de {MAX_INSTRUCTION_SKILLS_PER_APPLICATION} escolhidas
    </span>
  </div>

  <ul class="flex flex-wrap gap-2">
    {#each skills as skill (skill.id)}
      {@const checked = selected.includes(skill.id)}
      <li>
        <label
          title={skill.description || undefined}
          class={[
            'border-border hover:bg-muted/60 flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm transition',
            checked ? 'text-foreground bg-muted/40' : 'text-muted-foreground'
          ]}
        >
          <!-- Function binding keeps the box controlled, so a refused 4th pick stays unchecked. -->
          <Checkbox
            bind:checked={() => selected.includes(skill.id), (value) => toggle(skill.id, value)}
            {disabled}
          />
          <span class="max-w-60 truncate">{skill.name}</span>
        </label>
      </li>
    {/each}
  </ul>

  <p
    aria-live="polite"
    class={['text-xs', limitWarning ? 'text-warning font-medium' : 'text-muted-foreground']}
  >
    {#if limitWarning}
      {INSTRUCTION_SKILL_SELECTION_LIMIT_MESSAGE} Desmarque uma para escolher outra.
    {:else if activeCount > MAX_INSTRUCTION_SKILLS_PER_APPLICATION}
      Você tem {activeCount} skills ativas; só as {MAX_INSTRUCTION_SKILLS_PER_APPLICATION} primeiras
      vieram marcadas.
    {:else}
      As skills ativas vêm marcadas. Elas ajustam tom, ênfase e formato, sem inventar experiências.
    {/if}
  </p>
</fieldset>
