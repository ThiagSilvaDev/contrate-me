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
import { HttpError } from '../lib/http-error.js';
import * as profileRepo from '../repositories/profile-repository.js';

/** How one list section of the Master Profile is stored, and what a missing record is called. */
interface ProfileCollection<I> {
  notFoundMessage: string;
  create: (db: AppDatabase, input: I) => string;
  update: (db: AppDatabase, id: string, input: I) => boolean;
  remove: (db: AppDatabase, id: string) => boolean;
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
 * Reads and edits the Master Profile. Every change answers with the whole profile,
 * read in the same transaction as the write.
 */
export class ProfileService {
  constructor(private readonly db: AppDatabase) {}

  get(): FullProfile {
    return profileRepo.getFullProfile(this.db);
  }

  updateBasics(input: ProfileInput): FullProfile {
    return this.change(() => profileRepo.updateBasicProfile(this.db, input));
  }

  reorderSkillCategories(categoryIds: string[]): FullProfile {
    return this.change(() => {
      if (!profileRepo.reorderSkillCategories(this.db, categoryIds)) {
        throw new HttpError(400, 'Ordem de categorias inválida');
      }
    });
  }

  create<K extends ProfileCollectionKey>(key: K, input: ProfileCollectionInput<K>): FullProfile {
    const target = PROFILE_COLLECTIONS[key] as ProfileCollection<ProfileCollectionInput<K>>;
    return this.change(() => target.create(this.db, input));
  }

  update<K extends ProfileCollectionKey>(
    key: K,
    id: string,
    input: ProfileCollectionInput<K>
  ): FullProfile {
    const target = PROFILE_COLLECTIONS[key] as ProfileCollection<ProfileCollectionInput<K>>;
    return this.change(() => {
      if (!target.update(this.db, id, input)) {
        throw new HttpError(404, target.notFoundMessage);
      }
    });
  }

  remove(key: ProfileCollectionKey, id: string): FullProfile {
    const target = PROFILE_COLLECTIONS[key];
    return this.change(() => {
      if (!target.remove(this.db, id)) {
        throw new HttpError(404, target.notFoundMessage);
      }
    });
  }

  /**
   * TEMPORARY scaffolding for the SQLite -> Postgres migration: the Master Profile as a
   * database-agnostic document, without record ids.
   */
  exportBackup(): ProfileBackup {
    const profile = this.get();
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
  restoreBackup(backup: ProfileBackup): FullProfile {
    return this.change(() => {
      profileRepo.updateBasicProfile(this.db, backup.basics);
      profileRepo.clearProfileSections(this.db);
      for (const item of backup.experiences) profileRepo.createExperience(this.db, item);
      for (const item of backup.projects) profileRepo.createProject(this.db, item);
      for (const item of backup.educations) profileRepo.createEducation(this.db, item);
      for (const item of backup.skillCategories) profileRepo.createSkillCategory(this.db, item);
      for (const item of backup.certifications) profileRepo.createCertification(this.db, item);
      for (const item of backup.languages) profileRepo.createLanguage(this.db, item);
    });
  }

  /** Runs a write and reads the result atomically; a thrown error rolls the write back. */
  private change(write: () => unknown): FullProfile {
    return this.db.transaction(() => {
      write();
      return profileRepo.getFullProfile(this.db);
    });
  }
}
