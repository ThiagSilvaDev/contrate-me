import {
  FullProfileSchema,
  type CertificationInput,
  type EducationInput,
  type ExperienceInput,
  type LanguageInput,
  type ProfileBackup,
  type ProfileInput,
  type ProjectInput,
  type SkillCategoryInput,
  type SkillCategoryReorderInput
} from '@contrate-me/shared';
import { postJson, putJson, request } from './http.js';

const profileRequest = (path: string, init?: RequestInit) => request(path, init, FullProfileSchema);
const postProfile = (path: string, body: unknown) => postJson(path, body, FullProfileSchema);
const putProfile = (path: string, body: unknown) => putJson(path, body, FullProfileSchema);
const deleteProfileItem = (path: string) => profileRequest(path, { method: 'DELETE' });

export const profileApi = {
  getProfile: () => profileRequest('/api/profile'),

  // TEMPORARY scaffolding for the SQLite -> Postgres migration (Master Profile backup).
  profileBackupUrl: '/api/profile/backup',
  restoreProfileBackup: (backup: ProfileBackup) => postProfile('/api/profile/backup', backup),

  updateProfile: (payload: ProfileInput) => putProfile('/api/profile', payload),

  createExperience: (payload: ExperienceInput) => postProfile('/api/profile/experiences', payload),
  updateExperience: (id: string, payload: ExperienceInput) =>
    putProfile(`/api/profile/experiences/${id}`, payload),
  deleteExperience: (id: string) => deleteProfileItem(`/api/profile/experiences/${id}`),

  createProject: (payload: ProjectInput) => postProfile('/api/profile/projects', payload),
  updateProject: (id: string, payload: ProjectInput) =>
    putProfile(`/api/profile/projects/${id}`, payload),
  deleteProject: (id: string) => deleteProfileItem(`/api/profile/projects/${id}`),

  createEducation: (payload: EducationInput) => postProfile('/api/profile/educations', payload),
  updateEducation: (id: string, payload: EducationInput) =>
    putProfile(`/api/profile/educations/${id}`, payload),
  deleteEducation: (id: string) => deleteProfileItem(`/api/profile/educations/${id}`),

  createSkillCategory: (payload: SkillCategoryInput) => postProfile('/api/profile/skills', payload),
  updateSkillCategory: (id: string, payload: SkillCategoryInput) =>
    putProfile(`/api/profile/skills/${id}`, payload),
  reorderSkillCategories: (payload: SkillCategoryReorderInput) =>
    putProfile('/api/profile/skills/reorder', payload),
  deleteSkillCategory: (id: string) => deleteProfileItem(`/api/profile/skills/${id}`),

  createCertification: (payload: CertificationInput) =>
    postProfile('/api/profile/certifications', payload),
  updateCertification: (id: string, payload: CertificationInput) =>
    putProfile(`/api/profile/certifications/${id}`, payload),
  deleteCertification: (id: string) => deleteProfileItem(`/api/profile/certifications/${id}`),

  createLanguage: (payload: LanguageInput) => postProfile('/api/profile/languages', payload),
  updateLanguage: (id: string, payload: LanguageInput) =>
    putProfile(`/api/profile/languages/${id}`, payload),
  deleteLanguage: (id: string) => deleteProfileItem(`/api/profile/languages/${id}`)
};
