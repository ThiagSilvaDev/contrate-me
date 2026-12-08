<script lang="ts">
  import { FileText } from '@lucide/svelte';
  import type { FullProfile, ResumeEdits, TailoringPlan } from '@contrate-me/shared';
  import ReviewRecordFields from './ReviewRecordFields.svelte';

  interface Props {
    plan: TailoringPlan;
    profile: FullProfile;
    onchange: (next: ResumeEdits | undefined) => void;
  }

  let { plan, profile, onchange }: Props = $props();

  function replace<K extends keyof ResumeEdits>(key: K, value: ResumeEdits[K]) {
    const edits = { ...plan.resumeEdits };
    if (value) {
      edits[key] = value;
    } else {
      delete edits[key];
    }
    onchange(Object.keys(edits).length ? edits : undefined);
  }

  function replaceRecord<K extends Exclude<keyof ResumeEdits, 'profile'>>(
    key: K,
    id: string,
    value: NonNullable<ResumeEdits[K]>[string] | undefined
  ) {
    const records: NonNullable<ResumeEdits[K]> = { ...plan.resumeEdits?.[key] };
    if (value) {
      Object.assign(records, { [id]: value });
    } else {
      delete records[id];
    }
    replace(key, Object.keys(records).length ? records : undefined);
  }

  const periodFields = [
    { key: 'startDate', label: 'Início', max: 40 },
    { key: 'endDate', label: 'Fim', max: 40 }
  ] as const;
</script>

<section aria-labelledby="resume-details-title">
  <header class="border-border flex items-start gap-2 border-b px-4 py-3 sm:px-5">
    <FileText class="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <div class="min-w-0 flex-1">
      <h2 id="resume-details-title" class="text-sm font-semibold">Dados deste currículo</h2>
      <p class="text-muted-foreground text-xs">
        Contato, cargos, períodos e links usados só nesta candidatura. Seu Perfil Mestre não muda.
      </p>
    </div>
    {#if plan.resumeEdits}
      <span class="text-primary shrink-0 text-xs font-medium">Editado</span>
    {/if}
  </header>
  <div class="divide-border divide-y px-4 pb-3 sm:px-5">
    <ReviewRecordFields
      title="Identificação e contato"
      original={profile.profile}
      edits={plan.resumeEdits?.profile}
      onchange={(next) => replace('profile', next)}
      fields={[
        { key: 'fullName', label: 'Nome completo', required: true, max: 160 },
        { key: 'headline', label: 'Título profissional', max: 200 },
        { key: 'email', label: 'E-mail', max: 160 },
        { key: 'phone', label: 'Telefone', max: 60 },
        { key: 'location', label: 'Localização', max: 160 },
        { key: 'linkedinUrl', label: 'LinkedIn', max: 300 },
        { key: 'githubUrl', label: 'GitHub', max: 300 },
        { key: 'portfolioUrl', label: 'Portfólio', max: 300 }
      ]}
    />
    {#each profile.experiences.filter( ({ id }) => plan.experiences.some((entry) => entry.id === id && entry.included) ) as entry (entry.id)}
      <ReviewRecordFields
        title={`Experiência · ${plan.resumeEdits?.experiences?.[entry.id]?.company ?? entry.company}`}
        original={entry}
        edits={plan.resumeEdits?.experiences?.[entry.id]}
        onchange={(next) => replaceRecord('experiences', entry.id, next)}
        fields={[
          { key: 'role', label: 'Cargo', required: true, max: 160 },
          { key: 'subtitle', label: 'Subtítulo (opcional)', max: 160 },
          { key: 'company', label: 'Empresa', required: true, max: 160 },
          { key: 'location', label: 'Localização', max: 160 },
          { ...periodFields[0], required: true },
          periodFields[1],
          { key: 'isCurrent', label: 'Experiência atual', type: 'checkbox' }
        ]}
      />
    {/each}
    {#each profile.projects.filter( ({ id }) => plan.projects.some((entry) => entry.id === id && entry.included) ) as entry (entry.id)}
      <ReviewRecordFields
        title={`Projeto · ${plan.resumeEdits?.projects?.[entry.id]?.name ?? entry.name}`}
        original={entry}
        edits={plan.resumeEdits?.projects?.[entry.id]}
        onchange={(next) => replaceRecord('projects', entry.id, next)}
        fields={[
          { key: 'name', label: 'Nome do projeto', required: true, max: 160 },
          { key: 'roleOrContext', label: 'Papel ou contexto', max: 160 },
          ...periodFields,
          { key: 'isCurrent', label: 'Projeto atual', type: 'checkbox' },
          { key: 'techStack', label: 'Tecnologias (separadas por vírgulas)', type: 'list' },
          { key: 'url', label: 'Site do projeto', max: 300 },
          { key: 'repoUrl', label: 'Repositório', max: 300 }
        ]}
      />
    {/each}
    {#each profile.educations.filter( ({ id }) => plan.selectedEducationIds.includes(id) ) as entry (entry.id)}
      <ReviewRecordFields
        title={`Formação · ${plan.resumeEdits?.educations?.[entry.id]?.institution ?? entry.institution}`}
        original={entry}
        edits={plan.resumeEdits?.educations?.[entry.id]}
        onchange={(next) => replaceRecord('educations', entry.id, next)}
        fields={[
          { key: 'institution', label: 'Instituição', required: true, max: 180 },
          { key: 'degree', label: 'Diploma', required: true, max: 180 },
          { key: 'fieldOfStudy', label: 'Área de estudo', max: 180 },
          ...periodFields
        ]}
      />
    {/each}
    {#each profile.certifications.filter( ({ id }) => plan.selectedCertificationIds.includes(id) ) as entry (entry.id)}
      <ReviewRecordFields
        title={`Certificação · ${plan.resumeEdits?.certifications?.[entry.id]?.name ?? entry.name}`}
        original={entry}
        edits={plan.resumeEdits?.certifications?.[entry.id]}
        onchange={(next) => replaceRecord('certifications', entry.id, next)}
        fields={[
          { key: 'name', label: 'Certificação', required: true, max: 180 },
          { key: 'issuer', label: 'Emissora', max: 160 },
          { key: 'issueDate', label: 'Data de emissão', max: 40 },
          { key: 'url', label: 'Link da credencial', max: 300 }
        ]}
      />
    {/each}
    {#each profile.languages.filter( ({ id }) => plan.selectedLanguageIds.includes(id) ) as entry (entry.id)}
      <ReviewRecordFields
        title={`Idioma · ${plan.resumeEdits?.languages?.[entry.id]?.name ?? entry.name}`}
        original={entry}
        edits={plan.resumeEdits?.languages?.[entry.id]}
        onchange={(next) => replaceRecord('languages', entry.id, next)}
        fields={[
          { key: 'name', label: 'Idioma', required: true, max: 80 },
          { key: 'proficiency', label: 'Proficiência', required: true, max: 80 }
        ]}
      />
    {/each}
  </div>
</section>
