import type {
  CertificationInput,
  EducationInput,
  ExperienceInput,
  FullProfile,
  LanguageInput,
  ProfileInput,
  ProjectInput,
  SkillCategoryInput,
  SkillCategoryReorderInput
} from '@contrate-me/shared';
import { postJson, putJson, request } from './http.js';

export const profileApi = {
  getProfile: () => request<FullProfile>('/api/profile'),
  updateProfile: (payload: ProfileInput) => putJson<FullProfile>('/api/profile', payload),

  createExperience: (payload: ExperienceInput) =>
    postJson<FullProfile>('/api/profile/experiences', payload),
  updateExperience: (id: string, payload: ExperienceInput) =>
    putJson<FullProfile>(`/api/profile/experiences/${id}`, payload),
  deleteExperience: (id: string) =>
    request<FullProfile>(`/api/profile/experiences/${id}`, { method: 'DELETE' }),

  createProject: (payload: ProjectInput) => postJson<FullProfile>('/api/profile/projects', payload),
  updateProject: (id: string, payload: ProjectInput) =>
    putJson<FullProfile>(`/api/profile/projects/${id}`, payload),
  deleteProject: (id: string) =>
    request<FullProfile>(`/api/profile/projects/${id}`, { method: 'DELETE' }),

  createEducation: (payload: EducationInput) =>
    postJson<FullProfile>('/api/profile/educations', payload),
  updateEducation: (id: string, payload: EducationInput) =>
    putJson<FullProfile>(`/api/profile/educations/${id}`, payload),
  deleteEducation: (id: string) =>
    request<FullProfile>(`/api/profile/educations/${id}`, { method: 'DELETE' }),

  createSkillCategory: (payload: SkillCategoryInput) =>
    postJson<FullProfile>('/api/profile/skills', payload),
  updateSkillCategory: (id: string, payload: SkillCategoryInput) =>
    putJson<FullProfile>(`/api/profile/skills/${id}`, payload),
  reorderSkillCategories: (payload: SkillCategoryReorderInput) =>
    putJson<FullProfile>('/api/profile/skills/reorder', payload),
  deleteSkillCategory: (id: string) =>
    request<FullProfile>(`/api/profile/skills/${id}`, { method: 'DELETE' }),

  createCertification: (payload: CertificationInput) =>
    postJson<FullProfile>('/api/profile/certifications', payload),
  updateCertification: (id: string, payload: CertificationInput) =>
    putJson<FullProfile>(`/api/profile/certifications/${id}`, payload),
  deleteCertification: (id: string) =>
    request<FullProfile>(`/api/profile/certifications/${id}`, { method: 'DELETE' }),

  createLanguage: (payload: LanguageInput) =>
    postJson<FullProfile>('/api/profile/languages', payload),
  updateLanguage: (id: string, payload: LanguageInput) =>
    putJson<FullProfile>(`/api/profile/languages/${id}`, payload),
  deleteLanguage: (id: string) =>
    request<FullProfile>(`/api/profile/languages/${id}`, { method: 'DELETE' })
};
