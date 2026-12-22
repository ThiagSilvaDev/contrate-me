import type {
  CertificationInput,
  EducationInput,
  ExperienceInput,
  FullProfile,
  LanguageInput,
  ProfileBackup,
  ProfileInput,
  ProjectInput,
  SkillCategoryInput
} from '@contrate-me/shared';
import { PROFILE_BACKUP_FORMAT_VERSION } from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { withTransaction } from '../db/transaction.js';
import { HttpError } from '../lib/http-error.js';
import * as profileRepo from '../repositories/profile-repository.js';

/** How one list section of the Master Profile is stored, and what a missing record is called. */
interface ProfileCollection<I> {
  notFoundMessage: string;
  create: (db: AppDatabase, userId: string, input: I) => Promise<string>;
  update: (db: AppDatabase, userId: string, id: string, input: I) => Promise<boolean>;
  remove: (db: AppDatabase, userId: string, id: string) => Promise<boolean>;
}

function collection<I>(config: ProfileCollection<I>): ProfileCollection<I> {
  return config;
}

export const PROFILE_COLLECTIONS = {
  experiences: collection<ExperienceInput>({
    notFoundMessage: 'Experiência não encontrada',
    create: profileRepo.createExperience,
    update: profileRepo.updateExperience,
    remove: profileRepo.deleteExperience
  }),
  projects: collection<ProjectInput>({
    notFoundMessage: 'Projeto não encontrado',
    create: profileRepo.createProject,
    update: profileRepo.updateProject,
    remove: profileRepo.deleteProject
  }),
  educations: collection<EducationInput>({
    notFoundMessage: 'Formação não encontrada',
    create: profileRepo.createEducation,
    update: profileRepo.updateEducation,
    remove: profileRepo.deleteEducation
  }),
  skills: collection<SkillCategoryInput>({
    notFoundMessage: 'Categoria não encontrada',
    create: profileRepo.createSkillCategory,
    update: profileRepo.updateSkillCategory,
    remove: profileRepo.deleteSkillCategory
  }),
  certifications: collection<CertificationInput>({
    notFoundMessage: 'Certificação não encontrada',
    create: profileRepo.createCertification,
    update: profileRepo.updateCertification,
    remove: profileRepo.deleteCertification
  }),
  languages: collection<LanguageInput>({
    notFoundMessage: 'Idioma não encontrado',
    create: profileRepo.createLanguage,
    update: profileRepo.updateLanguage,
    remove: profileRepo.deleteLanguage
  })
};

export type ProfileCollectionKey = keyof typeof PROFILE_COLLECTIONS;
export type ProfileCollectionInput<K extends ProfileCollectionKey> =
  (typeof PROFILE_COLLECTIONS)[K] extends ProfileCollection<infer I> ? I : never;

/**
 * Reads and edits one user's Master Profile. Every change answers with the whole profile,
 * read in the same transaction as the write.
 */
export class ProfileService {
  constructor(
    private readonly db: AppDatabase,
    private readonly userId: string
  ) {}

  async get(): Promise<FullProfile> {
    return await profileRepo.getFullProfile(this.db, this.userId);
  }

  async updateBasics(input: ProfileInput): Promise<FullProfile> {
    return await this.change(() => profileRepo.updateBasicProfile(this.db, this.userId, input));
  }

  async reorderSkillCategories(categoryIds: string[]): Promise<FullProfile> {
    return await this.change(async () => {
      if (!(await profileRepo.reorderSkillCategories(this.db, this.userId, categoryIds))) {
        throw new HttpError(400, 'Ordem de categorias inválida');
      }
    });
  }

  async create<K extends ProfileCollectionKey>(
    key: K,
    input: ProfileCollectionInput<K>
  ): Promise<FullProfile> {
    const target = PROFILE_COLLECTIONS[key] as ProfileCollection<ProfileCollectionInput<K>>;
    return await this.change(() => target.create(this.db, this.userId, input));
  }

  async update<K extends ProfileCollectionKey>(
    key: K,
    id: string,
    input: ProfileCollectionInput<K>
  ): Promise<FullProfile> {
    const target = PROFILE_COLLECTIONS[key] as ProfileCollection<ProfileCollectionInput<K>>;
    return await this.change(async () => {
      if (!(await target.update(this.db, this.userId, id, input))) {
        throw new HttpError(404, target.notFoundMessage);
      }
    });
  }

  async remove(key: ProfileCollectionKey, id: string): Promise<FullProfile> {
    const target = PROFILE_COLLECTIONS[key];
    return await this.change(async () => {
      if (!(await target.remove(this.db, this.userId, id))) {
        throw new HttpError(404, target.notFoundMessage);
      }
    });
  }

  /**
   * TEMPORARY scaffolding for the SQLite -> Postgres migration: the Master Profile as a
   * database-agnostic document, without record ids. Intentionally excludes AI usage logs
   * (`ai_calls`), which belong to the local instance rather than the portable résumé profile.
   */
  async exportBackup(): Promise<ProfileBackup> {
    const profile = await this.get();
    const { id: _id, updatedAt: _updatedAt, ...basics } = profile.basics;
    return {
      formatVersion: PROFILE_BACKUP_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      basics,
      experiences: profile.experiences.map(({ id: _expId, profileId: _p, bullets, ...fields }) => ({
        ...fields,
        bullets: bullets.map(({ content, sortOrder }) => ({ content, sortOrder }))
      })),
      educations: profile.educations.map(({ id: _eduId, profileId: _p, ...fields }) => fields),
      projects: profile.projects.map(({ id: _projId, profileId: _p, bullets, ...fields }) => ({
        ...fields,
        bullets: bullets.map(({ content, sortOrder }) => ({ content, sortOrder }))
      })),
      skillCategories: profile.skillCategories.map(
        ({ id: _catId, profileId: _p, ...fields }) => fields
      ),
      certifications: profile.certifications.map(
        ({ id: _certId, profileId: _p, ...fields }) => fields
      ),
      languages: profile.languages.map(({ id: _langId, profileId: _p, ...fields }) => fields)
    };
  }

  /**
   * TEMPORARY scaffolding for the SQLite -> Postgres migration: replaces the whole Master
   * Profile with a backup in one transaction. Records get new ids.
   */
  async restoreBackup(backup: ProfileBackup): Promise<FullProfile> {
    return await this.change(async () => {
      await profileRepo.updateBasicProfile(this.db, this.userId, backup.basics);
      await profileRepo.clearProfileSections(this.db, this.userId);
      for (const item of backup.experiences)
        await profileRepo.createExperience(this.db, this.userId, item);
      for (const item of backup.projects)
        await profileRepo.createProject(this.db, this.userId, item);
      for (const item of backup.educations)
        await profileRepo.createEducation(this.db, this.userId, item);
      for (const item of backup.skillCategories)
        await profileRepo.createSkillCategory(this.db, this.userId, item);
      for (const item of backup.certifications)
        await profileRepo.createCertification(this.db, this.userId, item);
      for (const item of backup.languages)
        await profileRepo.createLanguage(this.db, this.userId, item);
    });
  }

  /** Runs a write and reads the result atomically; a thrown error rolls the write back. */
  private async change(write: () => Promise<unknown>): Promise<FullProfile> {
    return await withTransaction(this.db, async () => {
      await write();
      return await profileRepo.getFullProfile(this.db, this.userId);
    });
  }
}
