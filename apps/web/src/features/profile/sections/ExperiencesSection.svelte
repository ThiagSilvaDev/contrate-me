<script lang="ts">
  import { Calendar, MapPin } from '@lucide/svelte';
  import type { FullProfile } from '@contrate-me/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import ProfileItemRow from '../editors/ProfileItemRow.svelte';
  import ProfileSectionShell from '../editors/ProfileSectionShell.svelte';
  import { formatPeriod } from '../editors/profile-display.js';

  type ExperienceItem = FullProfile['experiences'][number];

  interface Props {
    experiences: FullProfile['experiences'];
    onAdd: () => void;
    onEdit: (exp: ExperienceItem) => void;
    onDelete: (exp: ExperienceItem) => void;
  }

  let { experiences, onAdd, onEdit, onDelete }: Props = $props();
</script>

<ProfileSectionShell
  id="section-experiences"
  title="Experiências Profissionais"
  subtitle="Cargos, empresas e bullets de impacto que compõem sua trajetória."
  count={experiences.length}
  addLabel="Adicionar experiência"
  {onAdd}
  isEmpty={experiences.length === 0}
  emptyTitle="Nenhuma experiência cadastrada ainda."
  emptyDescription="Adicione seus cargos anteriores ou atuais com bullets de impacto para enriquecer seu currículo."
>
  {#if experiences.length > 0}
    <ul class="divide-border divide-y" aria-label="Experiências profissionais">
      {#each experiences as exp (exp.id)}
        {@const period = formatPeriod(exp.startDate, exp.endDate, exp.isCurrent)}
        <ProfileItemRow
          title={exp.role || 'Cargo não informado'}
          subtitle={[exp.company, exp.subtitle].filter(Boolean).join(' · ')}
          noun="experiência"
          onEdit={() => onEdit(exp)}
          onDelete={() => onDelete(exp)}
        >
          {#snippet meta()}
            {#if period}
              <span class="inline-flex items-center gap-1">
                <Calendar class="size-3.5 shrink-0" aria-hidden="true" />
                {period}
              </span>
            {/if}
            {#if exp.location}
              <span class="inline-flex items-center gap-1">
                <MapPin class="size-3.5 shrink-0" aria-hidden="true" />
                {exp.location}
              </span>
            {/if}
            {#if exp.isCurrent}
              <Badge variant="outline" class="text-primary border-primary/30">Cargo atual</Badge>
            {/if}
          {/snippet}

          {#if exp.bullets.length}
            <ul
              class="text-foreground/90 marker:text-muted-foreground list-disc space-y-1.5 pl-5 text-sm"
            >
              {#each exp.bullets as bullet (bullet.id)}
                <li class="wrap-break-word">{bullet.content}</li>
              {/each}
            </ul>
          {:else}
            <p class="text-muted-foreground text-xs italic">Nenhum bullet de realização ainda.</p>
          {/if}
        </ProfileItemRow>
      {/each}
    </ul>
  {/if}
</ProfileSectionShell>
