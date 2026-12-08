import type {
  Certification,
  CertificationInput,
  Education,
  EducationInput,
  Experience,
  ExperienceInput,
  FullProfile,
  Language,
  LanguageInput,
  ProfileInput,
  Project,
  ProjectInput,
  SkillCategory,
  SkillCategoryInput
} from '@contrate-me/shared';
import { normalizeLookupKey } from '@contrate-me/shared';

export interface DraftBullet {
  id?: string;
  content: string;
}

export interface ExperienceDraft {
  company: string;
  role: string;
  subtitle: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  bullets: DraftBullet[];
}

export interface ProjectDraft {
  name: string;
  url: string;
  repoUrl: string;
  techStackText: string;
  bullets: DraftBullet[];
}

export interface EducationDraft {
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startDate: string;
  endDate: string;
}

export interface SkillCategoryDraft {
  name: string;
  skills: string[];
  skillDraft: string;
}

export interface CertificationDraft {
  name: string;
  issuer: string;
  issueDate: string;
  url: string;
}

export interface LanguageDraft {
  name: string;
  proficiency: string;
}

/** Drops blank bullets and numbers the rest; existing ids are kept so bullets stay stable on save. */
function toBulletPayloads(bullets: readonly DraftBullet[]) {
  return bullets
    .filter((bullet) => bullet.content.trim())
    .map((bullet, idx) => ({
      ...(bullet.id ? { id: bullet.id } : {}),
      content: bullet.content.trim(),
      sortOrder: idx
    }));
}

/** An editor always shows at least one (possibly empty) bullet row. */
function toBulletDrafts(bullets: readonly { id: string; content: string }[]): DraftBullet[] {
  return bullets.length > 0
    ? bullets.map(({ id, content }) => ({ id, content }))
    : [{ content: '' }];
}

export function splitCsv(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function mergeSkillWithDraft(skills: string[], draft: string | undefined): string[] {
  const trimmed = (draft ?? '').trim();
  if (!trimmed) return skills;
  const key = normalizeLookupKey(trimmed);
  const exists = skills.some((item) => normalizeLookupKey(item) === key);
  return exists ? skills : [...skills, trimmed];
}

export function createEmptyBasicProfile(): ProfileInput {
  return {
    fullName: '',
    headline: '',
    email: '',
    phone: '',
    location: '',
    linkedinUrl: '',
    githubUrl: '',
    portfolioUrl: '',
    summary: ''
  };
}

export function toBasicProfileForm(profile: FullProfile['profile']): ProfileInput {
  return {
    fullName: profile.fullName,
    headline: profile.headline,
    email: profile.email,
    phone: profile.phone,
    location: profile.location,
    linkedinUrl: profile.linkedinUrl,
    githubUrl: profile.githubUrl,
    portfolioUrl: profile.portfolioUrl,
    summary: profile.summary
  };
}

export function createEmptyExperienceDraft(): ExperienceDraft {
  return {
    company: '',
    role: '',
    subtitle: '',
    startDate: '',
    endDate: '',
    isCurrent: false,
    bullets: [{ content: '' }]
  };
}

export function createEmptyProjectDraft(): ProjectDraft {
  return {
    name: '',
    url: '',
    repoUrl: '',
    techStackText: '',
    bullets: [{ content: '' }]
  };
}

export function createEmptyEducationDraft(): EducationDraft {
  return {
    institution: '',
    degree: '',
    fieldOfStudy: '',
    startDate: '',
    endDate: ''
  };
}

export function createEmptySkillCategoryDraft(): SkillCategoryDraft {
  return {
    name: '',
    skills: [],
    skillDraft: ''
  };
}

export function createEmptyCertificationDraft(): CertificationDraft {
  return {
    name: '',
    issuer: '',
    issueDate: '',
    url: ''
  };
}

export function createEmptyLanguageDraft(): LanguageDraft {
  return {
    name: '',
    proficiency: ''
  };
}

export function validateExperienceDraft(draft: ExperienceDraft): string | null {
  if (!draft.company.trim() || !draft.role.trim() || !draft.startDate.trim()) {
    return 'Preencha empresa, cargo e data de início.';
  }
  return null;
}

export function validateProjectDraft(draft: ProjectDraft): string | null {
  return draft.name.trim() ? null : 'Informe o nome do projeto.';
}

export function validateEducation(
  edu: Pick<EducationDraft, 'institution' | 'degree'>
): string | null {
  if (!edu.institution.trim() || !edu.degree.trim()) {
    return 'Informe a instituição e selecione o tipo de diploma.';
  }
  return null;
}

export function validateSkillCategory(
  category: { name: string; skills: string[] },
  skillDraft?: string
): string | null {
  if (!category.name.trim() || mergeSkillWithDraft(category.skills, skillDraft).length === 0) {
    return 'Informe a categoria e adicione ao menos uma habilidade.';
  }
  return null;
}

export function validateCertification(cert: Pick<CertificationDraft, 'name'>): string | null {
  return cert.name.trim() ? null : 'Informe o nome da certificação.';
}

export function validateLanguage(lang: Pick<LanguageDraft, 'name' | 'proficiency'>): string | null {
  if (!lang.name.trim() || !lang.proficiency.trim()) {
    return 'Informe idioma e nível.';
  }
  return null;
}

export function toNewExperiencePayload(draft: ExperienceDraft, sortOrder: number): ExperienceInput {
  return {
    company: draft.company,
    role: draft.role,
    subtitle: draft.subtitle,
    location: '',
    startDate: draft.startDate,
    endDate: draft.isCurrent ? '' : draft.endDate,
    isCurrent: draft.isCurrent,
    sortOrder,
    bullets: toBulletPayloads(draft.bullets)
  };
}

export function toNewProjectPayload(draft: ProjectDraft, sortOrder: number): ProjectInput {
  return {
    name: draft.name,
    roleOrContext: '',
    url: draft.url,
    repoUrl: draft.repoUrl,
    techStack: splitCsv(draft.techStackText),
    startDate: '',
    endDate: '',
    isCurrent: false,
    sortOrder,
    bullets: toBulletPayloads(draft.bullets)
  };
}

export function toEducationPayload(edu: EducationDraft, sortOrder: number): EducationInput {
  return {
    institution: edu.institution,
    degree: edu.degree,
    fieldOfStudy: edu.fieldOfStudy,
    startDate: edu.startDate,
    endDate: edu.endDate,
    sortOrder
  };
}

export function toSkillCategoryPayload(
  category: { name: string; skills: string[] },
  skillDraft: string | undefined,
  sortOrder: number
): SkillCategoryInput {
  return {
    name: category.name,
    skills: mergeSkillWithDraft(category.skills, skillDraft),
    sortOrder
  };
}

export function toCertificationPayload(
  cert: CertificationDraft,
  sortOrder: number
): CertificationInput {
  return {
    name: cert.name,
    issuer: cert.issuer,
    issueDate: cert.issueDate,
    url: cert.url,
    sortOrder
  };
}

export function toExperienceDraft(exp: Experience): ExperienceDraft {
  return {
    company: exp.company,
    role: exp.role,
    subtitle: exp.subtitle ?? '',
    startDate: exp.startDate,
    endDate: exp.isCurrent ? '' : exp.endDate,
    isCurrent: exp.isCurrent,
    bullets: toBulletDrafts(exp.bullets)
  };
}

export function toProjectDraft(proj: Project): ProjectDraft {
  return {
    name: proj.name,
    url: proj.url,
    repoUrl: proj.repoUrl,
    techStackText: proj.techStack.join(', '),
    bullets: toBulletDrafts(proj.bullets)
  };
}

export function toEducationDraft(edu: Education): EducationDraft {
  return {
    institution: edu.institution,
    degree: edu.degree,
    fieldOfStudy: edu.fieldOfStudy,
    startDate: edu.startDate,
    endDate: edu.endDate
  };
}

export function toSkillCategoryDraft(cat: SkillCategory): SkillCategoryDraft {
  return {
    name: cat.name,
    skills: [...cat.skills],
    skillDraft: ''
  };
}

export function toCertificationDraft(cert: Certification): CertificationDraft {
  return {
    name: cert.name,
    issuer: cert.issuer,
    issueDate: cert.issueDate,
    url: cert.url
  };
}

export function toLanguageDraft(lang: Language): LanguageDraft {
  return {
    name: lang.name,
    proficiency: lang.proficiency
  };
}

export function toUpdatedExperiencePayload(
  exp: Experience,
  draft: ExperienceDraft
): ExperienceInput {
  return {
    company: draft.company,
    role: draft.role,
    subtitle: draft.subtitle,
    location: exp.location,
    startDate: draft.startDate,
    endDate: draft.isCurrent ? '' : draft.endDate,
    isCurrent: draft.isCurrent,
    sortOrder: exp.sortOrder,
    bullets: toBulletPayloads(draft.bullets)
  };
}

export function toUpdatedProjectPayload(proj: Project, draft: ProjectDraft): ProjectInput {
  return {
    name: draft.name,
    roleOrContext: proj.roleOrContext,
    url: draft.url,
    repoUrl: draft.repoUrl,
    techStack: splitCsv(draft.techStackText),
    startDate: proj.startDate,
    endDate: proj.endDate,
    isCurrent: proj.isCurrent,
    sortOrder: proj.sortOrder,
    bullets: toBulletPayloads(draft.bullets)
  };
}

export function toLanguagePayload(lang: LanguageDraft, sortOrder: number): LanguageInput {
  return {
    name: lang.name,
    proficiency: lang.proficiency,
    sortOrder
  };
}
