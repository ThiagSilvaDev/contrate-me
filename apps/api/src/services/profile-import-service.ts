import {
  PROFILE_BASIC_FIELDS,
  findSameCertification,
  findSameEducation,
  findSameExperience,
  findSameLanguage,
  findSameProject,
  findSameSkillCategory,
  isRepositoryUrl,
  newBullets,
  newSkills,
  normalizeCvText,
  redactCv,
  restoreCvText,
  type CvContacts,
  type ExperienceInput,
  type FullProfile,
  type ProfileImportDraft,
  type ProfileImportInput,
  type ProfileInput,
  type ProjectInput,
  type RedactedCv
} from '@vitfolio/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { withTransaction } from '../db/transaction.js';
import { HttpError } from '../lib/http-error.js';
import * as profileRepo from '../repositories/profile-repository.js';
import { getEffectiveDefaultModel } from '../repositories/settings-repository.js';
import { withAiContext } from './ai/ai-context.js';
import type { AiClient, ImportedProfile } from './ai/index.js';
import { requestSignal } from './ai/request-signal.js';

export interface ProfileImportServiceDeps {
  db: AppDatabase;
  config: AppConfig;
  ai: AiClient;
  /** Whose profile is filled. */
  userId: string;
}

/** Longest value of each contact field, as `ProfileInputSchema` accepts it. */
const CONTACT_LIMITS: Readonly<Record<keyof CvContacts, number>> = {
  fullName: 160,
  email: 160,
  phone: 60,
  location: 160,
  linkedinUrl: 300,
  githubUrl: 300,
  portfolioUrl: 300
};
const MAX_URL_LENGTH = 300;

/** Puts the private data back in every text of the model's answer. */
function restoreAll<T>(value: T, redacted: RedactedCv): T {
  if (typeof value === 'string') return restoreCvText(value, redacted) as T;
  if (Array.isArray(value)) return value.map((item) => restoreAll(item, redacted)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, restoreAll(item, redacted)])
    ) as T;
  }
  return value;
}

/** The first address of code and the first of anything else; the others stay unused. */
function pickUrls(links: readonly string[]): { url: string; repoUrl: string } {
  const valid = links.filter((link) => link && link.length <= MAX_URL_LENGTH);
  return {
    url: valid.find((link) => !isRepositoryUrl(link)) ?? '',
    repoUrl: valid.find(isRepositoryUrl) ?? ''
  };
}

/** The marks of an item, with those of its links on the fields where the links went. */
const marksOf = (unverified: readonly string[], urls: Readonly<Record<string, string>>): string[] =>
  unverified.flatMap((field) =>
    field === 'links' ? Object.keys(urls).filter((name) => urls[name]) : [field]
  );

/** Joins what the model organized with the contacts it never saw. */
export function buildImportDraft(
  imported: ImportedProfile,
  redacted: RedactedCv
): ProfileImportDraft {
  const { headline, summary, unverified, projects, certifications, ...sections } = restoreAll(
    imported,
    redacted
  );
  const contacts = Object.fromEntries(
    Object.entries(redacted.contacts).map(([field, value]) => [
      field,
      value.length <= CONTACT_LIMITS[field as keyof CvContacts] ? value : ''
    ])
  ) as unknown as CvContacts;
  const draft = {
    basics: { ...contacts, headline, summary, unverified },
    ...sections,
    projects: projects.map(({ links, unverified: marks, ...project }) => {
      const urls = pickUrls(links);
      return { ...project, ...urls, unverified: marksOf(marks, urls) };
    }),
    certifications: certifications.map(({ links, unverified: marks, ...certification }) => {
      const urls = { url: links.find((link) => link.length <= MAX_URL_LENGTH) ?? '' };
      return { ...certification, ...urls, unverified: marksOf(marks, urls) };
    })
  };
  const used = JSON.stringify(draft);
  return {
    ...draft,
    unusedLinks: redacted.links
      .map(({ url }) => url)
      .filter((url) => !used.includes(JSON.stringify(url).slice(1, -1)))
  };
}

const isEmptyImport = (imported: ImportedProfile): boolean =>
  !imported.summary &&
  [
    imported.experiences,
    imported.projects,
    imported.educations,
    imported.skillCategories,
    imported.certifications,
    imported.languages
  ].every((items) => items.length === 0);

/** Imports an existing CV into one user's Master Profile: a draft to review, then the save. */
export class ProfileImportService {
  constructor(private readonly deps: ProfileImportServiceDeps) {}

  /**
   * Turns the text of a CV into a draft of the profile. Writes nothing, and keeps neither the
   * text nor the draft. The personal data is taken out here, whatever the browser did.
   */
  async draft(
    cvText: string,
    { accountName = '', signal }: { accountName?: string; signal?: AbortSignal } = {}
  ): Promise<ProfileImportDraft> {
    const { db, config, ai, userId } = this.deps;
    const { basics } = await profileRepo.getFullProfile(db, userId);
    const redacted = redactCv(normalizeCvText(cvText), {
      knownNames: [basics.fullName, accountName]
    });
    const model = await getEffectiveDefaultModel(db, config, userId);
    const organize = () => withAiContext({ userId }, () => ai.importProfile(redacted.text, model));
    const imported = await (signal ? requestSignal.run(signal, organize) : organize());
    if (isEmptyImport(imported)) {
      throw new HttpError(
        422,
        'Não encontramos informações de currículo nesse texto. Confira o arquivo ou cole o texto do currículo.',
        { code: 'NOT_A_CV' }
      );
    }
    return buildImportDraft(imported, redacted);
  }

  /**
   * Adds the reviewed items in one transaction. An item the profile already has only gains
   * the bullets or skills it lacks, so saving the same import again changes nothing.
   */
  async save(input: ProfileImportInput): Promise<FullProfile> {
    const { db, userId } = this.deps;
    return await withTransaction(db, async () => {
      await profileRepo.lockProfile(db, userId);
      const profile = await profileRepo.getFullProfile(db, userId);
      await this.saveBasics(profile.basics, input);
      await this.saveRecords(profile, input);
      await this.saveSkills(profile, input);
      await this.saveOthers(profile, input);
      return await profileRepo.getFullProfile(db, userId);
    });
  }

  private async saveBasics(
    current: FullProfile['basics'],
    { basics, replaceBasics }: ProfileImportInput
  ): Promise<void> {
    const changes: Partial<ProfileInput> = {};
    for (const field of PROFILE_BASIC_FIELDS) {
      const value = basics[field];
      if (value && value !== current[field] && (!current[field] || replaceBasics.includes(field))) {
        changes[field] = value;
      }
    }
    if (!Object.keys(changes).length) return;
    const { id: _id, updatedAt: _updatedAt, ...fields } = current;
    await profileRepo.updateBasicProfile(this.deps.db, this.deps.userId, { ...fields, ...changes });
  }

  private async saveRecords(profile: FullProfile, input: ProfileImportInput): Promise<void> {
    const { db, userId } = this.deps;
    /** Adds the bullets a stored record lacks, and remembers them for the next item. */
    const addBullets = async (
      record: { id: string; bullets: { content: string }[] },
      bullets: string[]
    ) => {
      for (const content of newBullets(bullets, record.bullets)) {
        await profileRepo.appendRecordBullet(db, userId, record.id, content);
        record.bullets.push({ content });
      }
    };
    const rows = (bullets: string[]) =>
      newBullets(bullets, []).map((content, sortOrder) => ({ content, sortOrder }));

    const experiences: (Pick<ExperienceInput, 'company' | 'role' | 'startDate'> & StoredRecord)[] =
      [...profile.experiences];
    let sortOrder = nextSortOrder(profile.experiences);
    for (const { bullets, ...item } of input.experiences) {
      const same = findSameExperience(item, experiences);
      if (same) {
        await addBullets(same, bullets);
        continue;
      }
      const added = {
        ...item,
        endDate: item.isCurrent ? '' : item.endDate,
        bullets: rows(bullets)
      };
      const id = await profileRepo.createExperience(db, userId, {
        ...added,
        sortOrder: sortOrder++
      });
      experiences.push({ ...added, id });
    }

    const projects: (Pick<ProjectInput, 'name'> & StoredRecord)[] = [...profile.projects];
    sortOrder = nextSortOrder(profile.projects);
    for (const { bullets, ...item } of input.projects) {
      const same = findSameProject(item, projects);
      if (same) {
        await addBullets(same, bullets);
        continue;
      }
      const added = { ...item, bullets: rows(bullets) };
      const id = await profileRepo.createProject(db, userId, { ...added, sortOrder: sortOrder++ });
      projects.push({ ...added, id });
    }
  }

  private async saveSkills(profile: FullProfile, input: ProfileImportInput): Promise<void> {
    const { db, userId } = this.deps;
    const categories = profile.skillCategories.map(({ id, name, skills }) => ({
      id,
      name,
      skills: [...skills]
    }));
    let sortOrder = nextSortOrder(profile.skillCategories);
    for (const { name, skills } of input.skillCategories) {
      const added = newSkills(skills, categories);
      if (!added.length) continue;
      const same = findSameSkillCategory({ name }, categories);
      if (same) {
        for (const skill of added) await profileRepo.appendSkill(db, userId, same.id, skill);
        same.skills.push(...added);
        continue;
      }
      const id = await profileRepo.createSkillCategory(db, userId, {
        name,
        skills: added,
        sortOrder: sortOrder++
      });
      categories.push({ id, name, skills: added });
    }
  }

  private async saveOthers(profile: FullProfile, input: ProfileImportInput): Promise<void> {
    const { db, userId } = this.deps;
    const addNew = async <T>(
      items: readonly T[],
      stored: readonly (T & { sortOrder: number })[],
      find: (item: T, existing: readonly T[]) => T | undefined,
      create: (item: T & { sortOrder: number }) => Promise<string>
    ) => {
      const existing: T[] = [...stored];
      let sortOrder = nextSortOrder(stored);
      for (const item of items) {
        if (find(item, existing)) continue;
        await create({ ...item, sortOrder: sortOrder++ });
        existing.push(item);
      }
    };
    await addNew(input.educations, profile.educations, findSameEducation, (item) =>
      profileRepo.createEducation(db, userId, item)
    );
    await addNew(input.certifications, profile.certifications, findSameCertification, (item) =>
      profileRepo.createCertification(db, userId, item)
    );
    await addNew(input.languages, profile.languages, findSameLanguage, (item) =>
      profileRepo.createLanguage(db, userId, item)
    );
  }
}

/** What extending a stored record needs. */
interface StoredRecord {
  id: string;
  bullets: { content: string }[];
}

/** Imported items go after the ones the profile has, in the order of the CV. */
const nextSortOrder = (items: readonly { sortOrder: number }[]): number =>
  Math.max(-1, ...items.map(({ sortOrder }) => sortOrder)) + 1;
