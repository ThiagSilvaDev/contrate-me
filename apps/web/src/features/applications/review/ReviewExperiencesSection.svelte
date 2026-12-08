<script lang="ts">
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { Briefcase } from '@lucide/svelte';
  import { formatPeriod, type Experience, type ExperienceProposal } from '@contrate-me/shared';
  import ReviewBulletList from './ReviewBulletList.svelte';
  import ReviewSection from './ReviewSection.svelte';
  import { reviewItemId } from '../fit/fit-evidence.js';

  interface Props {
    experiences: ExperienceProposal[];
    profileExperiences: Experience[];
  }

  let { experiences = $bindable(), profileExperiences }: Props = $props();

  const records = $derived(new Map(profileExperiences.map((record) => [record.id, record])));
  const includedCount = $derived(experiences.filter((e) => e.included).length);
</script>

{#if experiences.length > 0}
  <ReviewSection
    id="review-experiences"
    title="Experiências Profissionais"
    icon={Briefcase}
    count={`${includedCount}/${experiences.length}`}
  >
    <ul class="divide-border divide-y">
      {#each experiences as exp, expIdx (exp.id)}
        {@const record = records.get(exp.id)}
        {@const period = record
          ? formatPeriod(record.startDate, record.endDate, { isCurrent: record.isCurrent })
          : exp.period}
        <li id={reviewItemId(exp.id)} class="scroll-mt-24 py-2.5 first:pt-0 last:pb-0">
          <div
            class={[
              'flex flex-wrap items-start justify-between gap-x-3 gap-y-1 transition-opacity',
              !exp.included && 'opacity-60'
            ]}
          >
            <label class="flex min-w-0 flex-1 basis-64 cursor-pointer items-start gap-3">
              <Checkbox bind:checked={exp.included} class="mt-0.5" />
              <span class="min-w-0">
                <span class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span class="text-foreground text-sm font-semibold"
                    >{record?.role ?? exp.role}</span
                  >
                  <span class="text-muted-foreground text-xs">{record?.company ?? exp.company}</span
                  >
                </span>
                {#if record?.subtitle}
                  <span class="text-muted-foreground block text-xs italic">{record.subtitle}</span>
                {/if}
                {#if exp.reason}
                  <span class="text-primary mt-0.5 block text-xs">{exp.reason}</span>
                {/if}
              </span>
            </label>

            <div
              class="text-muted-foreground flex shrink-0 items-center gap-3 pl-7 text-xs tabular-nums sm:pl-0"
            >
              {#if period}<span>{period}</span>{/if}
            </div>
          </div>

          {#if exp.included}
            <ReviewBulletList
              bind:bullets={experiences[expIdx].bullets}
              recordLabel={[record?.role ?? exp.role, record?.company ?? exp.company]
                .filter(Boolean)
                .join(' · ')}
            />
          {/if}
        </li>
      {/each}
    </ul>
  </ReviewSection>
{/if}
