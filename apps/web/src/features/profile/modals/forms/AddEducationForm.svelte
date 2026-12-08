<script lang="ts">
  import { BookOpen, BuildingComplex, Calendar, GraduationCap } from '@lucide/svelte';
  import { EDUCATION_DEGREE_GROUPS, findEducationDegreeOption } from '@contrate-me/shared';
  import { Label } from '$lib/components/ui/label/index.js';
  import type { EducationDraft } from '../../state/mappers.js';
  import ProfileTextField from './ProfileTextField.svelte';

  interface Props {
    draft: EducationDraft;
  }

  let { draft = $bindable<EducationDraft>() }: Props = $props();

  const selectedOption = $derived(findEducationDegreeOption(draft.degree));
  const hasLegacyDegree = $derived(Boolean(draft.degree.trim()) && !selectedOption);
</script>

<div class="space-y-3">
  <ProfileTextField
    id="modal-edu-institution"
    bind:value={draft.institution}
    placeholder="Instituição (ex: USP, Senai, FATEC) *"
    label="Instituição *"
    icon={BuildingComplex}
  />

  <div class="grid grid-cols-2 gap-3">
    <div class="min-w-0 space-y-1">
      <Label for="modal-edu-degree" class="text-muted-foreground gap-1.5 text-xs">
        <GraduationCap class="size-3.5" aria-hidden="true" />
        Tipo de diploma *
      </Label>
      <select
        id="modal-edu-degree"
        bind:value={draft.degree}
        class="border-input bg-card text-card-foreground h-9 w-full rounded-xl border px-2.5 text-sm"
      >
        <option value="" disabled>Selecione o tipo de diploma...</option>
        {#if hasLegacyDegree}
          <option value={draft.degree}>{draft.degree}</option>
        {/if}
        {#each EDUCATION_DEGREE_GROUPS as group (group.group)}
          <optgroup label={group.group}>
            {#each group.options as option (option.value)}
              <option value={option.value}>{option.label}</option>
            {/each}
          </optgroup>
        {/each}
      </select>
    </div>

    <ProfileTextField
      id="modal-edu-field"
      bind:value={draft.fieldOfStudy}
      placeholder="Ex: Ciência da Computação, Gestão de RH"
      label="Área / Curso"
      icon={BookOpen}
    />
  </div>

  {#if selectedOption}
    <p class="bg-muted text-muted-foreground rounded-xl px-3 py-2 text-xs">
      <span class="text-foreground font-medium">{selectedOption.label}:</span>
      {selectedOption.description}
    </p>
  {/if}

  <div class="grid grid-cols-2 gap-3">
    <ProfileTextField
      id="modal-edu-start"
      bind:value={draft.startDate}
      placeholder="Início (ex: 2018)"
      label="Início"
      icon={Calendar}
    />
    <ProfileTextField
      id="modal-edu-end"
      bind:value={draft.endDate}
      placeholder="Conclusão (ex: 2022)"
      label="Conclusão"
      icon={Calendar}
    />
  </div>
</div>
