<script lang="ts">
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { FolderGit2 } from '@lucide/svelte';
  import type { Project, ProjectProposal } from '@contrate-me/shared';
  import ReviewBulletList from './ReviewBulletList.svelte';
  import ReviewSection from './ReviewSection.svelte';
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
    <ul class="divide-border divide-y">
      {#each projects as proj, projIdx (proj.id)}
        {@const record = records.get(proj.id)}
        {@const techStack = [...new Set(record?.techStack ?? proj.techStack)]}
        <li id={reviewItemId(proj.id)} class="scroll-mt-24 py-2.5 first:pt-0 last:pb-0">
          <div
            class={[
              'flex flex-wrap items-start justify-between gap-x-3 gap-y-1 transition-opacity',
              !proj.included && 'opacity-60'
            ]}
          >
            <label class="flex min-w-0 flex-1 basis-64 cursor-pointer items-start gap-3">
              <Checkbox bind:checked={proj.included} class="mt-0.5" />
              <span class="min-w-0">
                <span class="text-foreground block text-sm font-semibold"
                  >{record?.name ?? proj.name}</span
                >
                {#if proj.reason}
                  <span class="text-primary mt-0.5 block text-xs">{proj.reason}</span>
                {/if}
                {#if techStack.length > 0}
                  <span class="mt-1.5 flex flex-wrap gap-1">
                    {#each techStack as tech (tech)}
                      <span
                        class="border-border bg-muted/60 text-foreground rounded-md border px-1.5 py-0.5 text-[11px]"
                      >
                        {tech}
                      </span>
                    {/each}
                  </span>
                {/if}
              </span>
            </label>
          </div>

          {#if proj.included}
            <ReviewBulletList
              bind:bullets={projects[projIdx].bullets}
              recordLabel={`Projeto ${record?.name ?? proj.name}`}
            />
          {/if}
        </li>
      {/each}
    </ul>
  </ReviewSection>
{/if}
