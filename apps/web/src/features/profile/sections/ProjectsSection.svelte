<script lang="ts">
  import { Calendar, GitBranch, Globe } from '@lucide/svelte';
  import type { FullProfile } from '@contrate-me/shared';
  import ExternalLink from '../editors/ExternalLink.svelte';
  import ProfileItemRow from '../editors/ProfileItemRow.svelte';
  import ProfileSectionShell from '../editors/ProfileSectionShell.svelte';
  import { formatPeriod } from '../editors/profile-display.js';

  type ProjectItem = FullProfile['projects'][number];

  interface Props {
    projects: FullProfile['projects'];
    onAdd: () => void;
    onEdit: (proj: ProjectItem) => void;
    onDelete: (proj: ProjectItem) => void;
  }

  let { projects, onAdd, onEdit, onDelete }: Props = $props();
</script>

<ProfileSectionShell
  id="section-projects"
  title="Projetos"
  subtitle="Projetos relevantes, open source ou pessoais com stack e resultados técnicos."
  count={projects.length}
  addLabel="Adicionar projeto"
  {onAdd}
  isEmpty={projects.length === 0}
  emptyTitle="Nenhum projeto cadastrado ainda."
  emptyDescription="Destaque projetos relevantes, open source ou pessoais com sua stack e entregas."
>
  {#if projects.length > 0}
    <ul class="divide-border divide-y" aria-label="Projetos">
      {#each projects as proj (proj.id)}
        {@const period = formatPeriod(proj.startDate, proj.endDate, proj.isCurrent)}
        <ProfileItemRow
          title={proj.name || 'Projeto sem nome'}
          subtitle={proj.roleOrContext}
          noun="projeto"
          onEdit={() => onEdit(proj)}
          onDelete={() => onDelete(proj)}
        >
          {#snippet meta()}
            {#if period}
              <span class="inline-flex items-center gap-1">
                <Calendar class="size-3.5 shrink-0" aria-hidden="true" />
                {period}
              </span>
            {/if}
            <ExternalLink url={proj.url} icon={Globe} />
            <ExternalLink url={proj.repoUrl} icon={GitBranch} />
          {/snippet}

          {#if proj.techStack.length}
            <ul class="flex flex-wrap gap-1.5" aria-label={`Stack de ${proj.name}`}>
              {#each proj.techStack as tech, index (`${tech}-${index}`)}
                <li
                  class="border-border bg-background text-foreground max-w-full rounded-md border px-2 py-0.5 text-xs wrap-break-word"
                >
                  {tech}
                </li>
              {/each}
            </ul>
          {/if}

          {#if proj.bullets.length}
            <ul
              class="text-foreground/90 marker:text-muted-foreground list-disc space-y-1.5 pl-5 text-sm"
            >
              {#each proj.bullets as bullet (bullet.id)}
                <li class="wrap-break-word">{bullet.content}</li>
              {/each}
            </ul>
          {:else}
            <p class="text-muted-foreground text-xs italic">Nenhum bullet de resultado ainda.</p>
          {/if}
        </ProfileItemRow>
      {/each}
    </ul>
  {/if}
</ProfileSectionShell>
