<script lang="ts">
  import { Calendar } from '@lucide/svelte';
  import type { FullProfile } from '@contrate-me/shared';
  import ProfileItemRow from '../editors/ProfileItemRow.svelte';
  import ProfileSectionShell from '../editors/ProfileSectionShell.svelte';
  import { formatPeriod } from '../editors/profile-display.js';

  type EducationItem = FullProfile['educations'][number];

  interface Props {
    educations: FullProfile['educations'];
    onAdd: () => void;
    onEdit: (edu: EducationItem) => void;
    onDelete: (edu: EducationItem) => void;
  }

  let { educations, onAdd, onEdit, onDelete }: Props = $props();
</script>

<ProfileSectionShell
  id="section-educations"
  title="Formação Acadêmica"
  subtitle="Graduações, pós-graduações e diplomas relevantes."
  count={educations.length}
  addLabel="Adicionar formação"
  {onAdd}
  isEmpty={educations.length === 0}
  emptyTitle="Nenhuma formação cadastrada ainda."
  emptyDescription="Inclua suas graduações, pós-graduações, cursos técnicos ou diplomas."
>
  {#if educations.length > 0}
    <ul class="divide-border divide-y" aria-label="Formação acadêmica">
      {#each educations as edu (edu.id)}
        {@const period = formatPeriod(edu.startDate, edu.endDate)}
        <ProfileItemRow
          title={[edu.degree, edu.fieldOfStudy].filter(Boolean).join(' em ') || 'Formação'}
          subtitle={edu.institution}
          noun="formação"
          onEdit={() => onEdit(edu)}
          onDelete={() => onDelete(edu)}
        >
          {#snippet meta()}
            {#if period}
              <span class="inline-flex items-center gap-1">
                <Calendar class="size-3.5 shrink-0" aria-hidden="true" />
                {period}
              </span>
            {/if}
          {/snippet}
        </ProfileItemRow>
      {/each}
    </ul>
  {/if}
</ProfileSectionShell>
