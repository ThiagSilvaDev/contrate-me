<script lang="ts">
  import { Briefcase, Sparkles } from '@lucide/svelte';
  import { formatPeriod, type Experience, type ExperienceProposal } from '@contrate-me/shared';
  import ReviewBulletList from './ReviewBulletList.svelte';
  import ReviewExcludedNote from './ReviewExcludedNote.svelte';
  import ReviewIncludeSwitch from './ReviewIncludeSwitch.svelte';
  import ReviewSection from './ReviewSection.svelte';
  import { inclusionSummary } from './review-metrics.js';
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
    <p class="text-muted-foreground mb-3 text-xs">
      {inclusionSummary(includedCount, experiences.length, ['experiência', 'experiências'])}
      Use a chave ao lado de cada uma para incluir ou tirar.
    </p>
    <ul class="space-y-2">
      {#each experiences as exp, expIdx (exp.id)}
        {@const record = records.get(exp.id)}
        {@const period = record
          ? formatPeriod(record.startDate, record.endDate, { isCurrent: record.isCurrent })
          : exp.period}
        {@const bulletsIn = exp.bullets.filter((bullet) => bullet.included).length}
        <li
          id={reviewItemId(exp.id)}
          class={[
            'scroll-mt-24 rounded-lg border px-3 py-2.5 transition-colors',
            exp.included ? 'border-border bg-card' : 'border-border/60 bg-muted/40 border-dashed'
          ]}
        >
          <div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
            <div class={['min-w-0 flex-1 basis-64', !exp.included && 'opacity-70']}>
              <p class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span class="text-foreground text-sm font-semibold">{record?.role ?? exp.role}</span
                >
                <span class="text-muted-foreground text-xs">{record?.company ?? exp.company}</span>
                {#if period}
                  <span class="text-muted-foreground text-xs tabular-nums">· {period}</span>
                {/if}
              </p>
              {#if record?.subtitle}
                <p class="text-muted-foreground text-xs italic">{record.subtitle}</p>
              {/if}
              {#if exp.reason}
                <p class="text-primary mt-0.5 flex gap-1 text-xs">
                  <Sparkles class="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                  <span>{exp.reason}</span>
                </p>
              {/if}
            </div>

            <ReviewIncludeSwitch
              id={`include-${exp.id}`}
              bind:included={exp.included}
              name={record?.role ?? exp.role}
            />
          </div>

          {#if exp.included}
            <p class="text-muted-foreground mt-1 text-[11px] tabular-nums">
              {bulletsIn} de {exp.bullets.length} bullets incluídos
            </p>
            <ReviewBulletList
              bind:bullets={experiences[expIdx].bullets}
              recordLabel={[record?.role ?? exp.role, record?.company ?? exp.company]
                .filter(Boolean)
                .join(' · ')}
            />
          {:else}
            <ReviewExcludedNote bulletCount={exp.bullets.length} />
          {/if}
        </li>
      {/each}
    </ul>
  </ReviewSection>
{/if}
