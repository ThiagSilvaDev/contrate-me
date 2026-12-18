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
import { firstRow, withTransaction } from '../db/transaction.js';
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

async function readDefaultProfileRow(db: AppDatabase) {
  return firstRow(await db.select().from(profiles).where(eq(profiles.id, DEFAULT_PROFILE_ID)));
}

export async function getFullProfile(db: AppDatabase): Promise<Promise<FullProfile>> {
  // `createDatabase` creates the default profile; this only heals a database edited by hand.
  let profileRow = await readDefaultProfileRow(db);
  if (!profileRow) {
    await ensureDefaultRecords(db);
    profileRow = (await readDefaultProfileRow(db))!;
  }

  const expRows = await db
    .select()
    .from(experiences)
    .where(eq(experiences.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(experiences.sortOrder), asc(experiences.id));

  const expBulletRows = await db
    .select()
    .from(experienceBullets)
    .orderBy(asc(experienceBullets.sortOrder), asc(experienceBullets.id));

  const expBulletsByExp = groupBy(expBulletRows, (row) => row.experienceId);

  const projRows = await db
    .select()
    .from(projects)
    .where(eq(projects.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(projects.sortOrder), asc(projects.id));

  const projBulletRows = await db
    .select()
    .from(projectBullets)
    .orderBy(asc(projectBullets.sortOrder), asc(projectBullets.id));

  const projBulletsByProj = groupBy(projBulletRows, (row) => row.projectId);

  const eduRows = await db
    .select()
    .from(educations)
    .where(eq(educations.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(educations.sortOrder), asc(educations.id));

  const skillRows = await db
    .select()
    .from(skillCategories)
    .where(eq(skillCategories.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(skillCategories.sortOrder), asc(skillCategories.id));

  const certRows = await db
    .select()
    .from(certifications)
    .where(eq(certifications.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(certifications.sortOrder), asc(certifications.id));

  const langRows = await db
    .select()
    .from(languages)
    .where(eq(languages.profileId, DEFAULT_PROFILE_ID))
    .orderBy(asc(languages.sortOrder), asc(languages.id));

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

export async function updateBasicProfile(db: AppDatabase, input: ProfileInput): Promise<void> {
  await db
    .update(profiles)
    .set({
      ...input,
      updatedAt: new Date().toISOString()
    })
    .where(eq(profiles.id, DEFAULT_PROFILE_ID));
}

export async function createExperience(db: AppDatabase, input: ExperienceInput): Promise<string> {
  const expId = crypto.randomUUID();
  const { bullets, ...expData } = input;

  await withTransaction(db, async () => {
    await db.insert(experiences).values({
      id: expId,
      profileId: DEFAULT_PROFILE_ID,
      ...expData
    });

    for (const row of toBulletRows(bullets)) {
      await db.insert(experienceBullets).values({ ...row, experienceId: expId });
    }
  });

  return expId;
}

export async function updateExperience(
  db: AppDatabase,
  id: string,
  input: ExperienceInput
): Promise<boolean> {
  const { bullets, ...expData } = input;

  return withTransaction(db, async () => {
    const existing = firstRow(await db.select().from(experiences).where(eq(experiences.id, id)));
    if (!existing) return false;

    await db.update(experiences).set(expData).where(eq(experiences.id, id));

    await db.delete(experienceBullets).where(eq(experienceBullets.experienceId, id));
    for (const row of toBulletRows(bullets)) {
      await db.insert(experienceBullets).values({ ...row, experienceId: id });
    }

    return true;
  });
}

/** False when no such record exists. */
export async function deleteExperience(db: AppDatabase, id: string): Promise<boolean> {
  return (await db.delete(experiences).where(eq(experiences.id, id)).returning()).length > 0;
}

export async function createProject(db: AppDatabase, input: ProjectInput): Promise<string> {
  const projId = crypto.randomUUID();

  await withTransaction(db, async () => {
    await db
      .insert(projects)
      .values({ id: projId, profileId: DEFAULT_PROFILE_ID, ...toProjectColumns(input) });

    for (const row of toBulletRows(input.bullets)) {
      await db.insert(projectBullets).values({ ...row, projectId: projId });
    }
  });

  return projId;
}

export async function updateProject(
  db: AppDatabase,
  id: string,
  input: ProjectInput
): Promise<boolean> {
  return withTransaction(db, async () => {
    const existing = firstRow(await db.select().from(projects).where(eq(projects.id, id)));
    if (!existing) return false;

    await db.update(projects).set(toProjectColumns(input)).where(eq(projects.id, id));

    // Bullets are replaced wholesale; ids the client sends are preserved.
    await db.delete(projectBullets).where(eq(projectBullets.projectId, id));
    for (const row of toBulletRows(input.bullets)) {
      await db.insert(projectBullets).values({ ...row, projectId: id });
    }

    return true;
  });
}

/** False when no such record exists. */
export async function deleteProject(db: AppDatabase, id: string): Promise<boolean> {
  return (await db.delete(projects).where(eq(projects.id, id)).returning()).length > 0;
}

export async function createEducation(db: AppDatabase, input: EducationInput): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(educations).values({
    id,
    profileId: DEFAULT_PROFILE_ID,
    ...input
  });
  return id;
}

export async function updateEducation(
  db: AppDatabase,
  id: string,
  input: EducationInput
): Promise<boolean> {
  const existing = firstRow(await db.select().from(educations).where(eq(educations.id, id)));
  if (!existing) return false;

  await db.update(educations).set(input).where(eq(educations.id, id));
  return true;
}

/** False when no such record exists. */
export async function deleteEducation(db: AppDatabase, id: string): Promise<boolean> {
  return (await db.delete(educations).where(eq(educations.id, id)).returning()).length > 0;
}

export async function createSkillCategory(
  db: AppDatabase,
  input: SkillCategoryInput
): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(skillCategories).values({
    id,
    profileId: DEFAULT_PROFILE_ID,
    name: input.name,
    skillsJson: JSON.stringify(input.skills),
    sortOrder: input.sortOrder
  });
  return id;
}

export async function updateSkillCategory(
  db: AppDatabase,
  id: string,
  input: SkillCategoryInput
): Promise<boolean> {
  const existing = firstRow(
    await db.select().from(skillCategories).where(eq(skillCategories.id, id))
  );
  if (!existing) return false;

  await db
    .update(skillCategories)
    .set({
      name: input.name,
      skillsJson: JSON.stringify(input.skills),
      sortOrder: input.sortOrder
    })
    .where(eq(skillCategories.id, id));
  return true;
}

const hasContent = (rows: Array<{ content: string }>, content: string) =>
  rows.some((row) => normalizeLookupKey(row.content) === normalizeLookupKey(content));

/**
 * Appends one bullet at the end of an experience or project, keeping the ids and
 * order of the existing bullets; the same text is not added twice. Returns false
 * when no such record exists.
 */
export async function appendRecordBullet(
  db: AppDatabase,
  recordId: string,
  content: string
): Promise<boolean> {
  return withTransaction(db, async () => {
    // The parent row is locked, so two appends at once never take the same position or both add one text.
    if (
      firstRow(
        await db.select().from(experiences).where(eq(experiences.id, recordId)).for('update')
      )
    ) {
      const rows = await db
        .select()
        .from(experienceBullets)
        .where(eq(experienceBullets.experienceId, recordId));
      if (hasContent(rows, content)) return true;
      await db.insert(experienceBullets).values({
        id: crypto.randomUUID(),
        experienceId: recordId,
        content,
        sortOrder: Math.max(-1, ...rows.map(({ sortOrder }) => sortOrder)) + 1
      });
      return true;
    }
    if (firstRow(await db.select().from(projects).where(eq(projects.id, recordId)).for('update'))) {
      const rows = await db
        .select()
        .from(projectBullets)
        .where(eq(projectBullets.projectId, recordId));
      if (hasContent(rows, content)) return true;
      await db.insert(projectBullets).values({
        id: crypto.randomUUID(),
        projectId: recordId,
        content,
        sortOrder: Math.max(-1, ...rows.map(({ sortOrder }) => sortOrder)) + 1
      });
      return true;
    }
    return false;
  });
}

/**
 * Appends a skill to a category unless it is already listed. False when the category is missing.
 * The category row stays locked until the write commits, so two appends at once both keep their skill.
 */
export async function appendSkill(
  db: AppDatabase,
  categoryId: string,
  skill: string
): Promise<boolean> {
  return withTransaction(db, async () => {
    const existing = firstRow(
      await db
        .select()
        .from(skillCategories)
        .where(eq(skillCategories.id, categoryId))
        .for('update')
    );
    if (!existing) return false;
    const skills = safeParseStringArray(existing.skillsJson);
    const key = normalizeLookupKey(skill);
    if (skills.some((item) => normalizeLookupKey(item) === key)) return true;
    await db
      .update(skillCategories)
      .set({ skillsJson: JSON.stringify([...skills, skill]) })
      .where(eq(skillCategories.id, categoryId));
    return true;
  });
}

/** False when no such record exists. */
export async function deleteSkillCategory(db: AppDatabase, id: string): Promise<boolean> {
  return (
    (await db.delete(skillCategories).where(eq(skillCategories.id, id)).returning()).length > 0
  );
}

export async function reorderSkillCategories(
  db: AppDatabase,
  categoryIds: string[]
): Promise<boolean> {
  return withTransaction(db, async () => {
    const current = await db
      .select({ id: skillCategories.id })
      .from(skillCategories)
      .where(eq(skillCategories.profileId, DEFAULT_PROFILE_ID));
    const currentIds = new Set(current.map(({ id }) => id));
    if (
      categoryIds.length !== current.length ||
      new Set(categoryIds).size !== categoryIds.length ||
      categoryIds.some((id) => !currentIds.has(id))
    ) {
      return false;
    }
    for (const [sortOrder, id] of categoryIds.entries()) {
      await db
        .update(skillCategories)
        .set({ sortOrder })
        .where(and(eq(skillCategories.profileId, DEFAULT_PROFILE_ID), eq(skillCategories.id, id)));
    }
    return true;
  });
}

export async function createCertification(
  db: AppDatabase,
  input: CertificationInput
): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(certifications).values({
    id,
    profileId: DEFAULT_PROFILE_ID,
    ...input
  });
  return id;
}

export async function updateCertification(
  db: AppDatabase,
  id: string,
  input: CertificationInput
): Promise<boolean> {
  const existing = firstRow(
    await db.select().from(certifications).where(eq(certifications.id, id))
  );
  if (!existing) return false;

  await db.update(certifications).set(input).where(eq(certifications.id, id));
  return true;
}

/** False when no such record exists. */
export async function deleteCertification(db: AppDatabase, id: string): Promise<boolean> {
  return (await db.delete(certifications).where(eq(certifications.id, id)).returning()).length > 0;
}

export async function createLanguage(db: AppDatabase, input: LanguageInput): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(languages).values({
    id,
    profileId: DEFAULT_PROFILE_ID,
    ...input
  });
  return id;
}

export async function updateLanguage(
  db: AppDatabase,
  id: string,
  input: LanguageInput
): Promise<boolean> {
  const existing = firstRow(await db.select().from(languages).where(eq(languages.id, id)));
  if (!existing) return false;

  await db.update(languages).set(input).where(eq(languages.id, id));
  return true;
}

/** False when no such record exists. */
export async function deleteLanguage(db: AppDatabase, id: string): Promise<boolean> {
  return (await db.delete(languages).where(eq(languages.id, id)).returning()).length > 0;
}

/**
 * TEMPORARY scaffolding for the SQLite -> Postgres migration (profile backup restore):
 * removes every list section of the Master Profile, keeping its basics. Bullets go
 * with their experience or project through the foreign key cascade.
 */
export async function clearProfileSections(db: AppDatabase): Promise<void> {
  await db.delete(experiences).where(eq(experiences.profileId, DEFAULT_PROFILE_ID));
  await db.delete(projects).where(eq(projects.profileId, DEFAULT_PROFILE_ID));
  await db.delete(educations).where(eq(educations.profileId, DEFAULT_PROFILE_ID));
  await db.delete(skillCategories).where(eq(skillCategories.profileId, DEFAULT_PROFILE_ID));
  await db.delete(certifications).where(eq(certifications.profileId, DEFAULT_PROFILE_ID));
  await db.delete(languages).where(eq(languages.profileId, DEFAULT_PROFILE_ID));
}
