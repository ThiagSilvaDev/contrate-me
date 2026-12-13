<script lang="ts">
  import { FolderGit2, Sparkles } from '@lucide/svelte';
  import { formatPeriod, type Project, type ProjectProposal } from '@contrate-me/shared';
  import ReviewBulletList from './ReviewBulletList.svelte';
  import ReviewExcludedNote from './ReviewExcludedNote.svelte';
  import ReviewIncludeSwitch from './ReviewIncludeSwitch.svelte';
  import ReviewSection from './ReviewSection.svelte';
  import { inclusionSummary } from './review-metrics.js';
  import { reviewItemId } from '../fit/fit-evidence.js';

  interface Props {
    projects: ProjectProposal[];
    profileProjects: Project[];
  }

  let { projects = $bindable(), profileProjects }: Props = $props();

  const records = $derived(new Map(profileProjects.map((record) => [record.id, record])));
  const includedCount = $derived(projects.filter((p) => p.included).length);
</script>

{#if projects.length > 0}
  <ReviewSection
    id="review-projects"
    title="Projetos"
    icon={FolderGit2}
    count={`${includedCount}/${projects.length}`}
  >
    <p class="text-muted-foreground mb-3 text-xs">
      {inclusionSummary(includedCount, projects.length, ['projeto', 'projetos'])}
      Use a chave ao lado de cada um para incluir ou tirar.
    </p>
    <ul class="space-y-2">
      {#each projects as proj, projIdx (proj.id)}
        {@const record = records.get(proj.id)}
        {@const name = record?.name ?? proj.name}
        {@const techStack = [...new Set(record?.techStack ?? proj.techStack)]}
        {@const period = record
          ? formatPeriod(record.startDate, record.endDate, { isCurrent: record.isCurrent })
          : ''}
        {@const bulletsIn = proj.bullets.filter((bullet) => bullet.included).length}
        <li
          id={reviewItemId(proj.id)}
          class={[
            'scroll-mt-24 rounded-lg border px-3 py-2.5 transition-colors',
            proj.included ? 'border-border bg-card' : 'border-border/60 bg-muted/40 border-dashed'
          ]}
        >
          <div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
            <div class={['min-w-0 flex-1 basis-64', !proj.included && 'opacity-70']}>
              <p class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span class="text-foreground text-sm font-semibold">{name}</span>
                {#if record?.roleOrContext}
                  <span class="text-muted-foreground text-xs">{record.roleOrContext}</span>
                {/if}
                {#if period}
                  <span class="text-muted-foreground text-xs tabular-nums">· {period}</span>
                {/if}
              </p>
              {#if proj.reason}
                <p class="text-primary mt-0.5 flex gap-1 text-xs">
                  <Sparkles class="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                  <span>{proj.reason}</span>
                </p>
              {/if}
              {#if techStack.length > 0}
                <p class="mt-1.5 flex flex-wrap gap-1">
                  {#each techStack as tech (tech)}
                    <span
                      class="border-border bg-muted/60 text-foreground rounded-md border px-1.5 py-0.5 text-[11px]"
                    >
                      {tech}
                    </span>
                  {/each}
                </p>
              {/if}
            </div>

            <ReviewIncludeSwitch
              id={`include-${proj.id}`}
              bind:included={proj.included}
              name={`Projeto ${name}`}
            />
          </div>

          {#if proj.included}
            <p class="text-muted-foreground mt-1 text-[11px] tabular-nums">
              {bulletsIn} de {proj.bullets.length} bullets incluídos
            </p>
            <ReviewBulletList
              bind:bullets={projects[projIdx].bullets}
              recordLabel={`Projeto ${name}`}
            />
          {:else}
            <ReviewExcludedNote bulletCount={proj.bullets.length} />
          {/if}
        </li>
      {/each}
    </ul>
  </ReviewSection>
{/if}
