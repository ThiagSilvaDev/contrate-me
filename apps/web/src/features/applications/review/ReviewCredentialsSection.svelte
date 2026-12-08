<script lang="ts">
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { Award, GraduationCap, Languages } from '@lucide/svelte';
  import type { FullProfile } from '@contrate-me/shared';
  import { router } from '../../../lib/router.svelte.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import { formatReviewPeriod, toggleIdInList } from './review-metrics.js';
  import ReviewSection from './ReviewSection.svelte';

  interface Props {
    profile: FullProfile;
    selectedEducationIds: string[];
    selectedLanguageIds: string[];
    selectedCertificationIds: string[];
  }

  let {
    profile,
    selectedEducationIds = $bindable(),
    selectedLanguageIds = $bindable(),
    selectedCertificationIds = $bindable()
  }: Props = $props();
</script>

{#snippet credential(
  name: string,
  description: string,
  period: string,
  selected: boolean,
  onToggle: () => void
)}
  <li>
    <label
      class={[
        'hover:bg-muted/60 -mx-2 flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-sm leading-snug transition',
        selected ? 'text-foreground' : 'text-muted-foreground'
      ]}
    >
      <Checkbox checked={selected} onCheckedChange={() => onToggle()} class="mt-0.5" />
      <span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span class="min-w-0 font-medium wrap-break-word">{name}</span>
        {#if description}
          <span class="text-muted-foreground min-w-0 text-xs wrap-break-word">{description}</span>
        {/if}
        {#if period}
          <span class="text-muted-foreground text-xs tabular-nums sm:ml-auto">{period}</span>
        {/if}
      </span>
    </label>
  </li>
{/snippet}

<ReviewSection
  id="review-education"
  highlightIds={['selectedEducationIds']}
  title="Formação Acadêmica"
  icon={GraduationCap}
  count={`${selectedEducationIds.length}/${profile.educations.length}`}
>
  {#snippet actions()}
    {#if profile.educations.length === 0}
      <Button
        variant="link"
        size="sm"
        class="px-0 text-xs"
        onclick={() => router.navigate('/profile')}
      >
        Adicionar ao currículo base
      </Button>
    {/if}
  {/snippet}
  {#if profile.educations.length > 0}
    <ul>
      {#each profile.educations as edu (edu.id)}
        {@render credential(
          edu.degree,
          [edu.institution, edu.fieldOfStudy].filter(Boolean).join(' · '),
          formatReviewPeriod(edu.startDate, edu.endDate),
          selectedEducationIds.includes(edu.id),
          () => (selectedEducationIds = toggleIdInList(selectedEducationIds, edu.id))
        )}
      {/each}
    </ul>
  {:else}
    <p class="text-muted-foreground text-xs">Nenhuma formação acadêmica cadastrada no perfil.</p>
  {/if}
</ReviewSection>

{#if profile.languages.length > 0}
  <ReviewSection
    id="review-languages"
    highlightIds={['selectedLanguageIds']}
    title="Idiomas"
    icon={Languages}
    count={`${selectedLanguageIds.length}/${profile.languages.length}`}
  >
    <ul>
      {#each profile.languages as lang (lang.id)}
        {@render credential(
          lang.name,
          lang.proficiency,
          '',
          selectedLanguageIds.includes(lang.id),
          () => (selectedLanguageIds = toggleIdInList(selectedLanguageIds, lang.id))
        )}
      {/each}
    </ul>
  </ReviewSection>
{/if}

{#if profile.certifications.length > 0}
  <ReviewSection
    id="review-certifications"
    highlightIds={['selectedCertificationIds']}
    title="Certificações"
    icon={Award}
    count={`${selectedCertificationIds.length}/${profile.certifications.length}`}
  >
    <ul>
      {#each profile.certifications as cert (cert.id)}
        {@render credential(
          cert.name,
          cert.issuer,
          cert.issueDate ?? '',
          selectedCertificationIds.includes(cert.id),
          () => (selectedCertificationIds = toggleIdInList(selectedCertificationIds, cert.id))
        )}
      {/each}
    </ul>
  </ReviewSection>
{/if}
