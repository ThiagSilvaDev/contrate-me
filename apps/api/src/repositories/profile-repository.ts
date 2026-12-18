import crypto from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import { normalizeLookupKey } from '@contrate-me/shared';
import type {
  CertificationInput,
  EducationInput,
  ExperienceInput,
  FullProfile,
  LanguageInput,
  ProfileInput,
  ProjectInput,
  SkillCategoryInput
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import {
  certifications,
  educations,
  experienceBullets,
  experiences,
  languages,
  profiles,
  projectBullets,
  projects,
  skillCategories
} from '../db/schema.js';
import { DEFAULT_PROFILE_ID, ensureDefaultRecords } from '../db/seed.js';
import { safeParseStringArray } from '../lib/json.js';

function groupBy<T, K>(rows: readonly T[], key: (row: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}

interface BulletInput {
  id?: string;
  content: string;
  sortOrder?: number;
}

/** Keeps a client-provided id (so it stays stable across edits) and defaults order to position. */
function toBulletRows(bullets: readonly BulletInput[]) {
  return bullets.map((bullet, idx) => ({
    id: bullet.id || crypto.randomUUID(),
    content: bullet.content,
    sortOrder: bullet.sortOrder ?? idx
  }));
}

/** Project columns shared by create and update: a current project has no end date. */
function toProjectColumns({ bullets: _bullets, techStack, ...fields }: ProjectInput) {
  return {
    ...fields,
    endDate: fields.isCurrent ? '' : fields.endDate,
    techStackJson: JSON.stringify(techStack)
  };
}

function readDefaultProfileRow(db: AppDatabase) {
  return db.select().from(profiles).where(eq(profiles.id, DEFAULT_PROFILE_ID)).get();
}

export function getFullProfile(db: AppDatabase): FullProfile {
  // `createDatabase` creates the default profile; this only heals a database edited by hand.
  let profileRow = readDefaultProfileRow(db);
  if (!profileRow) {
    ensureDefaultRecords(db);
    profileRow = readDefaultProfileRow(db)!;
  }

  const expRows = db
    .select()
    .from(experiences)
    .where(eq(experiences.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(experiences.sortOrder))
    .all();

  const expBulletRows = db
    .select()
    .from(experienceBullets)
    .orderBy(asc(experienceBullets.sortOrder))
    .all();

  const expBulletsByExp = groupBy(expBulletRows, (row) => row.experienceId);

  const projRows = db
    .select()
    .from(projects)
    .where(eq(projects.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(projects.sortOrder))
    .all();

  const projBulletRows = db
    .select()
    .from(projectBullets)
    .orderBy(asc(projectBullets.sortOrder))
    .all();

  const projBulletsByProj = groupBy(projBulletRows, (row) => row.projectId);

  const eduRows = db
    .select()
    .from(educations)
    .where(eq(educations.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(educations.sortOrder))
    .all();

  const skillRows = db
    .select()
    .from(skillCategories)
    .where(eq(skillCategories.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(skillCategories.sortOrder))
    .all();

  const certRows = db
    .select()
    .from(certifications)
    .where(eq(certifications.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(certifications.sortOrder))
    .all();

  const langRows = db
    .select()
    .from(languages)
    .where(eq(languages.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(languages.sortOrder))
    .all();

  return {
    basics: {
      id: profileRow.id,
      fullName: profileRow.fullName,
      headline: profileRow.headline,
      email: profileRow.email,
      phone: profileRow.phone,
      location: profileRow.location,
      linkedinUrl: profileRow.linkedinUrl,
      githubUrl: profileRow.githubUrl,
      portfolioUrl: profileRow.portfolioUrl,
      summary: profileRow.summary,
      updatedAt: profileRow.updatedAt
    },
    experiences: expRows.map((exp) => ({
      id: exp.id,
      profileId: exp.profileId,
      company: exp.company,
      role: exp.role,
      subtitle: exp.subtitle,
      location: exp.location,
      startDate: exp.startDate,
      endDate: exp.endDate,
      isCurrent: exp.isCurrent,
      sortOrder: exp.sortOrder,
      bullets: (expBulletsByExp.get(exp.id) ?? []).map((b) => ({
        id: b.id,
        experienceId: b.experienceId,
        content: b.content,
        sortOrder: b.sortOrder
      }))
    })),
    projects: projRows.map((proj) => ({
      id: proj.id,
      profileId: proj.profileId,
      name: proj.name,
      roleOrContext: proj.roleOrContext,
      url: proj.url,
      repoUrl: proj.repoUrl,
      techStack: safeParseStringArray(proj.techStackJson),
      startDate: proj.startDate,
      endDate: proj.endDate,
      isCurrent: proj.isCurrent,
      sortOrder: proj.sortOrder,
      bullets: (projBulletsByProj.get(proj.id) ?? []).map((b) => ({
        id: b.id,
        projectId: b.projectId,
        content: b.content,
        sortOrder: b.sortOrder
      }))
    })),
    educations: eduRows.map((edu) => ({
      id: edu.id,
      profileId: edu.profileId,
      institution: edu.institution,
      degree: edu.degree,
      fieldOfStudy: edu.fieldOfStudy,
      startDate: edu.startDate,
      endDate: edu.endDate,
      sortOrder: edu.sortOrder
    })),
    skillCategories: skillRows.map((cat) => ({
      id: cat.id,
      profileId: cat.profileId,
      name: cat.name,
      skills: safeParseStringArray(cat.skillsJson),
      sortOrder: cat.sortOrder
    })),
    certifications: certRows.map((cert) => ({
      id: cert.id,
      profileId: cert.profileId,
      name: cert.name,
      issuer: cert.issuer,
      issueDate: cert.issueDate,
      url: cert.url,
      sortOrder: cert.sortOrder
    })),
    languages: langRows.map((lang) => ({
      id: lang.id,
      profileId: lang.profileId,
      name: lang.name,
      proficiency: lang.proficiency,
      sortOrder: lang.sortOrder
    }))
  };
}

export function updateBasicProfile(db: AppDatabase, input: ProfileInput): void {
  db.update(profiles)
    .set({
      ...input,
      updatedAt: new Date().toISOString()
    })
    .where(eq(profiles.id, DEFAULT_PROFILE_ID))
    .run();
}

export function createExperience(db: AppDatabase, input: ExperienceInput): string {
  const expId = crypto.randomUUID();
  const { bullets, ...expData } = input;

  db.transaction((tx) => {
    tx.insert(experiences)
      .values({
        id: expId,
        profileId: DEFAULT_PROFILE_ID,
        ...expData
      })
      .run();

    for (const row of toBulletRows(bullets)) {
      tx.insert(experienceBullets)
        .values({ ...row, experienceId: expId })
        .run();
    }
  });

  return expId;
}

export function updateExperience(db: AppDatabase, id: string, input: ExperienceInput): boolean {
  const { bullets, ...expData } = input;

  return db.transaction((tx) => {
    const existing = tx.select().from(experiences).where(eq(experiences.id, id)).get();
    if (!existing) return false;

    tx.update(experiences).set(expData).where(eq(experiences.id, id)).run();

    tx.delete(experienceBullets).where(eq(experienceBullets.experienceId, id)).run();
    for (const row of toBulletRows(bullets)) {
      tx.insert(experienceBullets)
        .values({ ...row, experienceId: id })
        .run();
    }

    return true;
  });
}

/** False when no such record exists. */
export function deleteExperience(db: AppDatabase, id: string): boolean {
  return db.delete(experiences).where(eq(experiences.id, id)).run().changes > 0;
}

export function createProject(db: AppDatabase, input: ProjectInput): string {
  const projId = crypto.randomUUID();

  db.transaction((tx) => {
    tx.insert(projects)
      .values({ id: projId, profileId: DEFAULT_PROFILE_ID, ...toProjectColumns(input) })
      .run();

    for (const row of toBulletRows(input.bullets)) {
      tx.insert(projectBullets)
        .values({ ...row, projectId: projId })
        .run();
    }
  });

  return projId;
}

export function updateProject(db: AppDatabase, id: string, input: ProjectInput): boolean {
  return db.transaction((tx) => {
    const existing = tx.select().from(projects).where(eq(projects.id, id)).get();
    if (!existing) return false;

    tx.update(projects).set(toProjectColumns(input)).where(eq(projects.id, id)).run();

    // Bullets are replaced wholesale; ids the client sends are preserved.
    tx.delete(projectBullets).where(eq(projectBullets.projectId, id)).run();
    for (const row of toBulletRows(input.bullets)) {
      tx.insert(projectBullets)
        .values({ ...row, projectId: id })
        .run();
    }

    return true;
  });
}

/** False when no such record exists. */
export function deleteProject(db: AppDatabase, id: string): boolean {
  return db.delete(projects).where(eq(projects.id, id)).run().changes > 0;
}

export function createEducation(db: AppDatabase, input: EducationInput): string {
  const id = crypto.randomUUID();
  db.insert(educations)
    .values({
      id,
      profileId: DEFAULT_PROFILE_ID,
      ...input
    })
    .run();
  return id;
}

export function updateEducation(db: AppDatabase, id: string, input: EducationInput): boolean {
  const existing = db.select().from(educations).where(eq(educations.id, id)).get();
  if (!existing) return false;

  db.update(educations).set(input).where(eq(educations.id, id)).run();
  return true;
}

/** False when no such record exists. */
export function deleteEducation(db: AppDatabase, id: string): boolean {
  return db.delete(educations).where(eq(educations.id, id)).run().changes > 0;
}

export function createSkillCategory(db: AppDatabase, input: SkillCategoryInput): string {
  const id = crypto.randomUUID();
  db.insert(skillCategories)
    .values({
      id,
      profileId: DEFAULT_PROFILE_ID,
      name: input.name,
      skillsJson: JSON.stringify(input.skills),
      sortOrder: input.sortOrder
    })
    .run();
  return id;
}

export function updateSkillCategory(
  db: AppDatabase,
  id: string,
  input: SkillCategoryInput
): boolean {
  const existing = db.select().from(skillCategories).where(eq(skillCategories.id, id)).get();
  if (!existing) return false;

  db.update(skillCategories)
    .set({
      name: input.name,
      skillsJson: JSON.stringify(input.skills),
      sortOrder: input.sortOrder
    })
    .where(eq(skillCategories.id, id))
    .run();
  return true;
}

const hasContent = (rows: Array<{ content: string }>, content: string) =>
  rows.some((row) => normalizeLookupKey(row.content) === normalizeLookupKey(content));

/**
 * Appends one bullet at the end of an experience or project, keeping the ids and
 * order of the existing bullets; the same text is not added twice. Returns false
 * when no such record exists.
 */
export function appendRecordBullet(db: AppDatabase, recordId: string, content: string): boolean {
  return db.transaction((tx) => {
    if (tx.select().from(experiences).where(eq(experiences.id, recordId)).get()) {
      const rows = tx
        .select()
        .from(experienceBullets)
        .where(eq(experienceBullets.experienceId, recordId))
        .all();
      if (hasContent(rows, content)) return true;
      tx.insert(experienceBullets)
        .values({
          id: crypto.randomUUID(),
          experienceId: recordId,
          content,
          sortOrder: Math.max(-1, ...rows.map(({ sortOrder }) => sortOrder)) + 1
        })
        .run();
      return true;
    }
    if (tx.select().from(projects).where(eq(projects.id, recordId)).get()) {
      const rows = tx
        .select()
        .from(projectBullets)
        .where(eq(projectBullets.projectId, recordId))
        .all();
      if (hasContent(rows, content)) return true;
      tx.insert(projectBullets)
        .values({
          id: crypto.randomUUID(),
          projectId: recordId,
          content,
          sortOrder: Math.max(-1, ...rows.map(({ sortOrder }) => sortOrder)) + 1
        })
        .run();
      return true;
    }
    return false;
  });
}

/** Appends a skill to a category unless it is already listed. False when the category is missing. */
export function appendSkill(db: AppDatabase, categoryId: string, skill: string): boolean {
  const existing = db
    .select()
    .from(skillCategories)
    .where(eq(skillCategories.id, categoryId))
    .get();
  if (!existing) return false;
  const skills = safeParseStringArray(existing.skillsJson);
  const key = normalizeLookupKey(skill);
  if (skills.some((item) => normalizeLookupKey(item) === key)) return true;
  db.update(skillCategories)
    .set({ skillsJson: JSON.stringify([...skills, skill]) })
    .where(eq(skillCategories.id, categoryId))
    .run();
  return true;
}

/** False when no such record exists. */
export function deleteSkillCategory(db: AppDatabase, id: string): boolean {
  return db.delete(skillCategories).where(eq(skillCategories.id, id)).run().changes > 0;
}

export function reorderSkillCategories(db: AppDatabase, categoryIds: string[]): boolean {
  return db.transaction((tx) => {
    const current = tx
      .select({ id: skillCategories.id })
      .from(skillCategories)
      .where(eq(skillCategories.profileId, DEFAULT_PROFILE_ID))
      .all();
    const currentIds = new Set(current.map(({ id }) => id));
    if (
      categoryIds.length !== current.length ||
      new Set(categoryIds).size !== categoryIds.length ||
      categoryIds.some((id) => !currentIds.has(id))
    ) {
      return false;
    }
    categoryIds.forEach((id, sortOrder) => {
      tx.update(skillCategories)
        .set({ sortOrder })
        .where(and(eq(skillCategories.profileId, DEFAULT_PROFILE_ID), eq(skillCategories.id, id)))
        .run();
    });
    return true;
  });
}

export function createCertification(db: AppDatabase, input: CertificationInput): string {
  const id = crypto.randomUUID();
  db.insert(certifications)
    .values({
      id,
      profileId: DEFAULT_PROFILE_ID,
      ...input
    })
    .run();
  return id;
}

export function updateCertification(
  db: AppDatabase,
  id: string,
  input: CertificationInput
): boolean {
  const existing = db.select().from(certifications).where(eq(certifications.id, id)).get();
  if (!existing) return false;

  db.update(certifications).set(input).where(eq(certifications.id, id)).run();
  return true;
}

/** False when no such record exists. */
export function deleteCertification(db: AppDatabase, id: string): boolean {
  return db.delete(certifications).where(eq(certifications.id, id)).run().changes > 0;
}

export function createLanguage(db: AppDatabase, input: LanguageInput): string {
  const id = crypto.randomUUID();
  db.insert(languages)
    .values({
      id,
      profileId: DEFAULT_PROFILE_ID,
      ...input
    })
    .run();
  return id;
}

export function updateLanguage(db: AppDatabase, id: string, input: LanguageInput): boolean {
  const existing = db.select().from(languages).where(eq(languages.id, id)).get();
  if (!existing) return false;

  db.update(languages).set(input).where(eq(languages.id, id)).run();
  return true;
}

/** False when no such record exists. */
export function deleteLanguage(db: AppDatabase, id: string): boolean {
  return db.delete(languages).where(eq(languages.id, id)).run().changes > 0;
}

/**
 * TEMPORARY scaffolding for the SQLite -> Postgres migration (profile backup restore):
 * removes every list section of the Master Profile, keeping its basics. Bullets go
 * with their experience or project through the foreign key cascade.
 */
export function clearProfileSections(db: AppDatabase): void {
  db.delete(experiences).where(eq(experiences.profileId, DEFAULT_PROFILE_ID)).run();
  db.delete(projects).where(eq(projects.profileId, DEFAULT_PROFILE_ID)).run();
  db.delete(educations).where(eq(educations.profileId, DEFAULT_PROFILE_ID)).run();
  db.delete(skillCategories).where(eq(skillCategories.profileId, DEFAULT_PROFILE_ID)).run();
  db.delete(certifications).where(eq(certifications.profileId, DEFAULT_PROFILE_ID)).run();
  db.delete(languages).where(eq(languages.profileId, DEFAULT_PROFILE_ID)).run();
}
