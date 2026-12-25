import type { ProfileBasicField } from '@vitfolio/shared';
import type {
  ImportReview,
  ReviewBullet,
  ReviewCertification,
  ReviewEducation,
  ReviewExperience,
  ReviewLanguage,
  ReviewProject,
  ReviewSection,
  ReviewSkillCategory
} from '../state/import-review.js';

/** The ID of the control an error key points to. */
export const fieldId = (errorKey: string): string => `cv-import-${errorKey}`;

export const BASIC_LABELS: Record<ProfileBasicField, string> = {
  fullName: 'Nome completo',
  headline: 'Título profissional',
  email: 'E-mail',
  phone: 'Telefone',
  location: 'Localização',
  linkedinUrl: 'LinkedIn',
  githubUrl: 'GitHub',
  portfolioUrl: 'Portfólio ou site',
  summary: 'Resumo profissional'
};

interface TextField {
  field: string;
  label: string;
  required?: boolean;
  placeholder?: string;
}

interface SectionText {
  title: string;
  /** Used in "Não encontramos…". */
  inline: string;
  fields: readonly TextField[];
}

const DATES = [
  { field: 'startDate', label: 'Início', placeholder: 'Ex.: Mar 2021' },
  { field: 'endDate', label: 'Fim', placeholder: 'Ex.: Dez 2023' }
];

export const SECTION_TEXT: Record<ReviewSection, SectionText> = {
  experiences: {
    title: 'Experiências',
    inline: 'experiências',
    fields: [
      { field: 'role', label: 'Cargo', required: true },
      { field: 'company', label: 'Empresa', required: true },
      { ...DATES[0]!, required: true },
      DATES[1]!,
      { field: 'location', label: 'Local' }
    ]
  },
  projects: {
    title: 'Projetos',
    inline: 'projetos',
    fields: [
      { field: 'name', label: 'Nome do projeto', required: true },
      { field: 'roleOrContext', label: 'Papel ou contexto' },
      { field: 'techStackText', label: 'Tecnologias', placeholder: 'Separe por vírgulas' },
      { field: 'url', label: 'Link do projeto' },
      { field: 'repoUrl', label: 'Link do código' },
      ...DATES
    ]
  },
  skillCategories: {
    title: 'Habilidades',
    inline: 'habilidades',
    fields: [{ field: 'name', label: 'Nome do grupo', required: true }]
  },
  educations: {
    title: 'Formação',
    inline: 'formação',
    fields: [
      { field: 'institution', label: 'Instituição', required: true },
      { field: 'fieldOfStudy', label: 'Curso' },
      { field: 'startDate', label: 'Início', placeholder: 'Ex.: 2018' },
      { field: 'endDate', label: 'Conclusão', placeholder: 'Ex.: 2022' }
    ]
  },
  certifications: {
    title: 'Certificações e cursos',
    inline: 'certificações',
    fields: [
      { field: 'name', label: 'Nome', required: true },
      { field: 'issuer', label: 'Emissor' },
      { field: 'issueDate', label: 'Data', placeholder: 'Ex.: 2024' },
      { field: 'url', label: 'Link' }
    ]
  },
  languages: {
    title: 'Idiomas',
    inline: 'idiomas',
    fields: [
      { field: 'name', label: 'Idioma', required: true },
      { field: 'proficiency', label: 'Nível', required: true, placeholder: 'Ex.: Intermediário' }
    ]
  }
};

/** What to check in a field of an item; an empty one is a date the app could not confirm. */
export const fieldWarning = (value: string): string =>
  value.trim()
    ? 'Não achamos isso assim nesta parte do currículo. Confira.'
    : 'Não conseguimos confirmar esta data no currículo. Confira e preencha.';

export const currentWarning = (isCurrent: boolean): string =>
  isCurrent
    ? 'Não achamos nesta parte do currículo que isso continua. Confira.'
    : 'O currículo parece dizer que isso continua até hoje. Confira.';

/** More words than these say less than the sentence without them. */
const MAX_LISTED = 4;

export function bulletWarning({ unverified, elsewhere }: ReviewBullet): string {
  const missing = unverified.length
    ? `Não está no currículo: ${unverified.join(', ')}. Confira antes de salvar.`
    : '';
  const moved =
    elsewhere.length > MAX_LISTED
      ? 'Este texto está em outra parte do currículo. Confira se é deste item.'
      : elsewhere.length
        ? `Está em outra parte do currículo: ${elsewhere.join(', ')}. Confira se é deste item.`
        : '';
  return [missing, moved].filter(Boolean).join(' ');
}

const joined = (...parts: string[]): string =>
  parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' · ');

/** What names an item in the review; never empty, so its checkbox always has a name. */
export function itemTitle(
  section: ReviewSection,
  item: ImportReview[ReviewSection][number]
): string {
  switch (section) {
    case 'experiences': {
      const { role, company } = item as ReviewExperience;
      return joined(role, company) || 'Experiência sem nome';
    }
    case 'projects':
      return joined((item as ReviewProject).name) || 'Projeto sem nome';
    case 'skillCategories':
      return joined((item as ReviewSkillCategory).name) || 'Grupo sem nome';
    case 'educations': {
      const { degree, fieldOfStudy, institution } = item as ReviewEducation;
      return joined(fieldOfStudy || degree, institution) || 'Formação sem nome';
    }
    case 'certifications': {
      const { name, issuer } = item as ReviewCertification;
      return joined(name, issuer) || 'Certificação sem nome';
    }
    case 'languages': {
      const { name, proficiency } = item as ReviewLanguage;
      return joined(name, proficiency) || 'Idioma sem nome';
    }
  }
}

/** "a", "a e b", "a, b e c". */
export const listText = (items: string[]): string =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items.at(-1)}` : (items[0] ?? '');
