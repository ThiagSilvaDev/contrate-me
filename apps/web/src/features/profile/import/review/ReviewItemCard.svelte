<script lang="ts">
  import { EDUCATION_DEGREE_GROUPS, findEducationDegreeOption } from '@vitfolio/shared';
  import type { FullProfile } from '@vitfolio/shared';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import SkillListInput from '../../editors/SkillListInput.svelte';
  import {
    addsToExisting,
    countNewBullets,
    isInProfile,
    type ImportReview,
    type ReviewEducation,
    type ReviewErrors,
    type ReviewExperience,
    type ReviewProject,
    type ReviewSection,
    type ReviewSkillCategory
  } from '../state/import-review.js';
  import FieldNotes from './FieldNotes.svelte';
  import ReviewBullets from './ReviewBullets.svelte';
  import ReviewField from './ReviewField.svelte';
  import {
    currentWarning,
    fieldId,
    fieldWarning,
    itemTitle,
    SECTION_TEXT
  } from './review-sections.js';

  interface Props {
    section: ReviewSection;
    /** Part of the review's own state: the fields write to it. */
    item: ImportReview[ReviewSection][number];
    profile: FullProfile;
    errors: ReviewErrors;
    onClearError: (key: string) => void;
  }

  let { section, item = $bindable(), profile, errors, onClearError }: Props = $props();

  const texts = $derived(item as unknown as Record<string, string>);
  const record = $derived(
    section === 'experiences' || section === 'projects'
      ? (item as ReviewExperience | ReviewProject)
      : null
  );
  const education = $derived(section === 'educations' ? (item as ReviewEducation) : null);
  const skills = $derived(section === 'skillCategories' ? (item as ReviewSkillCategory) : null);

  const known = $derived(isInProfile(section, item, profile));
  const knownNote = $derived.by(() => {
    if (!known) return '';
    if (!addsToExisting(section)) {
      return 'Não será repetido. Se for outro, marque e mude os dados.';
    }
    const added = countNewBullets(section, item as ReviewExperience | ReviewProject, profile);
    if (!added) return 'Não há nada novo nele.';
    return added === 1
      ? 'Se incluir, só o tópico que falta será adicionado.'
      : `Se incluir, só os ${added} tópicos que faltam serão adicionados.`;
  });

  function edited(field: string) {
    item.unverified = item.unverified.filter((name) => name !== field);
    onClearError(`${item.key}.${field}`);
  }
</script>

<li class="panel min-w-0 p-4">
  <div class="flex items-start gap-3">
    <Checkbox id={fieldId(item.key)} bind:checked={item.included} class="mt-0.5" />
    <div class="min-w-0 flex-1">
      <h4>
        <Label
          for={fieldId(item.key)}
          class={`block text-sm leading-snug font-semibold wrap-anywhere ${item.included ? '' : 'text-muted-foreground'}`}
        >
          <span class="sr-only">Incluir</span>
          {itemTitle(section, item)}
        </Label>
      </h4>
      {#if known}
        <p class="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <Badge variant="secondary">Já está no perfil</Badge>
          {knownNote}
        </p>
      {:else if !item.included}
        <p class="text-muted-foreground mt-1 text-xs">Fica de fora do perfil.</p>
      {/if}
    </div>
  </div>

  {#if item.included}
    <div class="mt-4 space-y-4">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {#each SECTION_TEXT[section].fields as { field, label, required, placeholder } (field)}
          <ReviewField
            errorKey={`${item.key}.${field}`}
            {label}
            {required}
            {placeholder}
            bind:value={texts[field]!}
            error={errors[`${item.key}.${field}`]}
            warning={item.unverified.includes(field) ? fieldWarning(texts[field]!) : ''}
            disabled={field === 'endDate' && record?.isCurrent}
            onEdit={() => edited(field)}
          />
        {/each}

        {#if education}
          {@const key = `${item.key}.degree`}
          <div class="min-w-0 space-y-1">
            <Label for={fieldId(key)} class="text-muted-foreground gap-1 text-xs">
              Tipo de formação <span class="font-normal">(obrigatório)</span>
            </Label>
            <select
              id={fieldId(key)}
              bind:value={education.degree}
              onchange={() => edited('degree')}
              aria-invalid={errors[key] ? 'true' : undefined}
              aria-describedby={`${fieldId(key)}-notes`}
              class="border-input bg-card text-card-foreground aria-invalid:border-destructive h-9 w-full rounded-xl border px-2.5 text-sm"
            >
              <option value="" disabled>Selecione</option>
              {#if education.degree && !findEducationDegreeOption(education.degree)}
                <option value={education.degree}>{education.degree}</option>
              {/if}
              {#each EDUCATION_DEGREE_GROUPS as group (group.title)}
                <optgroup label={group.title}>
                  {#each group.options as option (option.value)}
                    <option value={option.value}>{option.label}</option>
                  {/each}
                </optgroup>
              {/each}
            </select>
            <FieldNotes
              id={`${fieldId(key)}-notes`}
              error={errors[key]}
              warning={item.unverified.includes('degree') ? fieldWarning(education.degree) : ''}
            />
          </div>
        {/if}
      </div>

      {#if record}
        {@const notes = `${fieldId(`${item.key}.isCurrent`)}-notes`}
        {@const isDoubtful = item.unverified.includes('isCurrent')}
        <div class="space-y-1">
          <label class="text-muted-foreground flex w-fit items-center gap-2 text-xs font-medium">
            <Checkbox
              bind:checked={record.isCurrent}
              onCheckedChange={(checked) => {
                edited('isCurrent');
                if (!checked) return;
                record.endDate = '';
                edited('endDate');
              }}
              aria-describedby={isDoubtful ? notes : undefined}
            />
            {section === 'experiences' ? 'Trabalho aqui atualmente' : 'Projeto em andamento'}
          </label>
          <FieldNotes id={notes} warning={isDoubtful ? currentWarning(record.isCurrent) : ''} />
        </div>
        <ReviewBullets itemKey={item.key} bind:bullets={record.bullets} {errors} {onClearError} />
      {/if}

      {#if skills}
        {@const key = `${item.key}.skills`}
        <div id={fieldId(key)} tabindex="-1" class="space-y-1 outline-none">
          <SkillListInput
            bind:skills={skills.skills}
            bind:draft={skills.skillDraft}
            otherSkillCategories={profile.skillCategories}
          />
          <FieldNotes id={`${fieldId(key)}-notes`} error={errors[key]} />
        </div>
      {/if}
    </div>
  {/if}
</li>
