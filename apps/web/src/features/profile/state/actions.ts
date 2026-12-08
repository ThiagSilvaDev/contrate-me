import type {
  Certification,
  Education,
  Experience,
  FullProfile,
  Language,
  Project,
  SkillCategory
} from '@contrate-me/shared';
import { api } from '../../../lib/api/index.js';
import {
  createEmptyCertificationDraft,
  createEmptyEducationDraft,
  createEmptyExperienceDraft,
  createEmptyLanguageDraft,
  createEmptyProjectDraft,
  createEmptySkillCategoryDraft,
  type ExperienceDraft,
  type ProjectDraft,
  type EducationDraft,
  type SkillCategoryDraft,
  type CertificationDraft,
  type LanguageDraft,
  toCertificationDraft,
  toCertificationPayload,
  toEducationDraft,
  toEducationPayload,
  toExperienceDraft,
  toLanguageDraft,
  toLanguagePayload,
  toNewExperiencePayload,
  toNewProjectPayload,
  toProjectDraft,
  toSkillCategoryDraft,
  toSkillCategoryPayload,
  toUpdatedExperiencePayload,
  toUpdatedProjectPayload,
  validateCertification,
  validateEducation,
  validateExperienceDraft,
  validateLanguage,
  validateProjectDraft,
  validateSkillCategory
} from './mappers.js';
import type { AddModalType } from './sections.js';

/** User-facing toast copy for each profile item type, kept together so wording stays consistent. */
const COPY = {
  experience: {
    updated: 'Experiência atualizada!',
    updateError: 'Erro ao atualizar experiência',
    created: 'Experiência adicionada!',
    createError: 'Erro ao adicionar experiência',
    removed: 'Experiência removida.',
    removeError: 'Erro ao remover experiência'
  },
  project: {
    updated: 'Projeto atualizado!',
    updateError: 'Erro ao atualizar projeto',
    created: 'Projeto adicionado!',
    createError: 'Erro ao adicionar projeto',
    removed: 'Projeto removido.',
    removeError: 'Erro ao remover projeto'
  },
  education: {
    updated: 'Formação atualizada!',
    updateError: 'Erro ao atualizar formação',
    created: 'Formação adicionada!',
    createError: 'Erro ao adicionar formação',
    removed: 'Formação removida.',
    removeError: 'Erro ao remover formação'
  },
  skillCategory: {
    updated: 'Categoria de habilidades atualizada!',
    updateError: 'Erro ao atualizar habilidades',
    created: 'Categoria de habilidades adicionada!',
    createError: 'Erro ao salvar habilidades',
    removed: 'Categoria removida.',
    removeError: 'Erro ao remover categoria'
  },
  certification: {
    updated: 'Certificação atualizada!',
    updateError: 'Erro ao atualizar certificação',
    created: 'Certificação adicionada!',
    createError: 'Erro ao adicionar certificação',
    removed: 'Certificação removida.',
    removeError: 'Erro ao remover certificação'
  },
  language: {
    updated: 'Idioma atualizado!',
    updateError: 'Erro ao atualizar idioma',
    created: 'Idioma adicionado!',
    createError: 'Erro ao adicionar idioma',
    removed: 'Idioma removido.',
    removeError: 'Erro ao remover idioma'
  }
} as const;

export interface ProfileMutationSpec {
  error?: string | null;
  action: () => Promise<FullProfile>;
  success: string;
  fallback: string;
}

export interface ProfileDeleteSpec extends ProfileMutationSpec {
  title: string;
  message: string;
}

export type EditItemTarget =
  | { type: 'experience'; item: Experience }
  | { type: 'project'; item: Project }
  | { type: 'education'; item: Education }
  | { type: 'skillCategory'; item: SkillCategory }
  | { type: 'certification'; item: Certification }
  | { type: 'language'; item: Language };

export type ItemEditor =
  | { type: 'experience'; item: Experience | null; draft: ExperienceDraft }
  | { type: 'project'; item: Project | null; draft: ProjectDraft }
  | { type: 'education'; item: Education | null; draft: EducationDraft }
  | { type: 'skillCategory'; item: SkillCategory | null; draft: SkillCategoryDraft }
  | { type: 'certification'; item: Certification | null; draft: CertificationDraft }
  | { type: 'language'; item: Language | null; draft: LanguageDraft };

export function createItemEditor(type: AddModalType): ItemEditor {
  switch (type) {
    case 'experience':
      return { type, item: null, draft: createEmptyExperienceDraft() };
    case 'project':
      return { type, item: null, draft: createEmptyProjectDraft() };
    case 'education':
      return { type, item: null, draft: createEmptyEducationDraft() };
    case 'skillCategory':
      return { type, item: null, draft: createEmptySkillCategoryDraft() };
    case 'certification':
      return { type, item: null, draft: createEmptyCertificationDraft() };
    case 'language':
      return { type, item: null, draft: createEmptyLanguageDraft() };
  }
}

export function editItem(target: EditItemTarget): ItemEditor {
  switch (target.type) {
    case 'experience':
      return { ...target, draft: toExperienceDraft(target.item) };
    case 'project':
      return { ...target, draft: toProjectDraft(target.item) };
    case 'education':
      return { ...target, draft: toEducationDraft(target.item) };
    case 'skillCategory':
      return { ...target, draft: toSkillCategoryDraft(target.item) };
    case 'certification':
      return { ...target, draft: toCertificationDraft(target.item) };
    case 'language':
      return { ...target, draft: toLanguageDraft(target.item) };
  }
}

export function buildUpdateItemSpec(target: ItemEditor): ProfileMutationSpec {
  if (!target.item) throw new Error('Missing item');
  switch (target.type) {
    case 'experience':
      return {
        error: validateExperienceDraft(target.draft),
        action: () =>
          api.updateExperience(
            target.item!.id,
            toUpdatedExperiencePayload(target.item!, target.draft)
          ),
        success: COPY.experience.updated,
        fallback: COPY.experience.updateError
      };
    case 'project':
      return {
        error: validateProjectDraft(target.draft),
        action: () =>
          api.updateProject(target.item!.id, toUpdatedProjectPayload(target.item!, target.draft)),
        success: COPY.project.updated,
        fallback: COPY.project.updateError
      };
    case 'education':
      return {
        error: validateEducation(target.draft),
        action: () =>
          api.updateEducation(
            target.item!.id,
            toEducationPayload(target.draft, target.item!.sortOrder)
          ),
        success: COPY.education.updated,
        fallback: COPY.education.updateError
      };
    case 'skillCategory':
      return {
        error: validateSkillCategory(target.draft, target.draft.skillDraft),
        action: () =>
          api.updateSkillCategory(
            target.item!.id,
            toSkillCategoryPayload(target.draft, target.draft.skillDraft, target.item!.sortOrder)
          ),
        success: COPY.skillCategory.updated,
        fallback: COPY.skillCategory.updateError
      };
    case 'certification':
      return {
        error: validateCertification(target.draft),
        action: () =>
          api.updateCertification(
            target.item!.id,
            toCertificationPayload(target.draft, target.item!.sortOrder)
          ),
        success: COPY.certification.updated,
        fallback: COPY.certification.updateError
      };
    case 'language':
      return {
        error: validateLanguage(target.draft),
        action: () =>
          api.updateLanguage(
            target.item!.id,
            toLanguagePayload(target.draft, target.item!.sortOrder)
          ),
        success: COPY.language.updated,
        fallback: COPY.language.updateError
      };
  }
}

export function buildCreateItemSpec(
  editor: ItemEditor,
  profile: FullProfile | null
): ProfileMutationSpec {
  switch (editor.type) {
    case 'experience':
      return {
        error: validateExperienceDraft(editor.draft),
        action: () =>
          api.createExperience(
            toNewExperiencePayload(editor.draft, profile?.experiences.length ?? 0)
          ),
        success: COPY.experience.created,
        fallback: COPY.experience.createError
      };
    case 'project':
      return {
        error: validateProjectDraft(editor.draft),
        action: () =>
          api.createProject(toNewProjectPayload(editor.draft, profile?.projects.length ?? 0)),
        success: COPY.project.created,
        fallback: COPY.project.createError
      };
    case 'education':
      return {
        error: validateEducation(editor.draft),
        action: () =>
          api.createEducation(toEducationPayload(editor.draft, profile?.educations.length ?? 0)),
        success: COPY.education.created,
        fallback: COPY.education.createError
      };
    case 'skillCategory':
      return {
        error: validateSkillCategory(editor.draft, editor.draft.skillDraft),
        action: () =>
          api.createSkillCategory(
            toSkillCategoryPayload(
              editor.draft,
              editor.draft.skillDraft,
              profile?.skillCategories.length ?? 0
            )
          ),
        success: COPY.skillCategory.created,
        fallback: COPY.skillCategory.createError
      };
    case 'certification':
      return {
        error: validateCertification(editor.draft),
        action: () =>
          api.createCertification(
            toCertificationPayload(editor.draft, profile?.certifications.length ?? 0)
          ),
        success: COPY.certification.created,
        fallback: COPY.certification.createError
      };
    case 'language':
      return {
        error: validateLanguage(editor.draft),
        action: () =>
          api.createLanguage(toLanguagePayload(editor.draft, profile?.languages.length ?? 0)),
        success: COPY.language.created,
        fallback: COPY.language.createError
      };
  }
}

export const profileItemDeletes = {
  experience: (exp: Experience): ProfileDeleteSpec => {
    const label = [exp.role, exp.company].filter(Boolean).join(' — ') || 'esta experiência';
    return {
      title: 'Excluir experiência',
      message: `Tem certeza que deseja excluir "${label}"? Esta ação não pode ser desfeita.`,
      action: () => api.deleteExperience(exp.id),
      success: COPY.experience.removed,
      fallback: COPY.experience.removeError
    };
  },
  project: (proj: Project): ProfileDeleteSpec => ({
    title: 'Excluir projeto',
    message: `Tem certeza que deseja excluir o projeto "${proj.name.trim() || 'este projeto'}"? Esta ação não pode ser desfeita.`,
    action: () => api.deleteProject(proj.id),
    success: COPY.project.removed,
    fallback: COPY.project.removeError
  }),
  education: (edu: Education): ProfileDeleteSpec => {
    const label = [edu.degree, edu.institution].filter(Boolean).join(' — ') || 'esta formação';
    return {
      title: 'Excluir formação',
      message: `Tem certeza que deseja excluir "${label}"? Esta ação não pode ser desfeita.`,
      action: () => api.deleteEducation(edu.id),
      success: COPY.education.removed,
      fallback: COPY.education.removeError
    };
  },
  skillCategory: (cat: SkillCategory): ProfileDeleteSpec => ({
    title: 'Excluir categoria de habilidades',
    message: `Tem certeza que deseja excluir a categoria "${cat.name.trim() || 'esta categoria'}" e todas as suas habilidades? Esta ação não pode ser desfeita.`,
    action: () => api.deleteSkillCategory(cat.id),
    success: COPY.skillCategory.removed,
    fallback: COPY.skillCategory.removeError
  }),
  language: (lang: Language): ProfileDeleteSpec => ({
    title: 'Excluir idioma',
    message: `Tem certeza que deseja excluir o idioma "${lang.name.trim() || 'este idioma'}"? Esta ação não pode ser desfeita.`,
    action: () => api.deleteLanguage(lang.id),
    success: COPY.language.removed,
    fallback: COPY.language.removeError
  }),
  certification: (cert: Certification): ProfileDeleteSpec => ({
    title: 'Excluir certificação',
    message: `Tem certeza que deseja excluir a certificação "${cert.name.trim() || 'esta certificação'}"? Esta ação não pode ser desfeita.`,
    action: () => api.deleteCertification(cert.id),
    success: COPY.certification.removed,
    fallback: COPY.certification.removeError
  })
};
