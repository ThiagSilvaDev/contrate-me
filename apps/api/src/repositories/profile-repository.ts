import crypto from 'node:crypto';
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
import { DEFAULT_PROFILE_ID, ensureDefaultRecords } from '../db/seed.js';
import { withTransaction } from '../db/transaction.js';
import { safeParseStringArray } from '../lib/json.js';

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
  return db.profile.findUnique({ where: { id: DEFAULT_PROFILE_ID } });
}

export async function getFullProfile(db: AppDatabase): Promise<FullProfile> {
  // `createDatabase` creates the default profile; this only heals a database edited by hand.
  let profileRow = await readDefaultProfileRow(db);
  if (!profileRow) {
    await ensureDefaultRecords(db);
    profileRow = (await readDefaultProfileRow(db))!;
  }

  const sectionOrder = [{ sortOrder: 'asc' }, { id: 'asc' }] as const;

  const expRows = await db.experience.findMany({
    where: { profileId: DEFAULT_PROFILE_ID },
    orderBy: [...sectionOrder],
    include: { bullets: { orderBy: [...sectionOrder] } }
  });

  const projRows = await db.project.findMany({
    where: { profileId: DEFAULT_PROFILE_ID },
    orderBy: [...sectionOrder],
    include: { bullets: { orderBy: [...sectionOrder] } }
  });

  const eduRows = await db.education.findMany({
    where: { profileId: DEFAULT_PROFILE_ID },
    orderBy: [...sectionOrder]
  });

  const skillRows = await db.skillCategory.findMany({
    where: { profileId: DEFAULT_PROFILE_ID },
    orderBy: [...sectionOrder]
  });

  const certRows = await db.certification.findMany({
    where: { profileId: DEFAULT_PROFILE_ID },
    orderBy: [...sectionOrder]
  });

  const langRows = await db.language.findMany({
    where: { profileId: DEFAULT_PROFILE_ID },
    orderBy: [...sectionOrder]
  });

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
      bullets: exp.bullets.map((b) => ({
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
      bullets: proj.bullets.map((b) => ({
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
  await db.profile.updateMany({
    where: { id: DEFAULT_PROFILE_ID },
    data: {
      ...input,
      updatedAt: new Date().toISOString()
    }
  });
}

export async function createExperience(db: AppDatabase, input: ExperienceInput): Promise<string> {
  const expId = crypto.randomUUID();
  const { bullets, ...expData } = input;
  const bulletRows = toBulletRows(bullets);

  await withTransaction(db, async () => {
    await db.experience.create({
      data: {
        id: expId,
        profileId: DEFAULT_PROFILE_ID,
        ...expData
      }
    });

    if (bulletRows.length > 0) {
      await db.experienceBullet.createMany({
        data: bulletRows.map((row) => ({ ...row, experienceId: expId }))
      });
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
  const bulletRows = toBulletRows(bullets);

  return withTransaction(db, async () => {
    const existing = await db.experience.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return false;

    await db.experience.update({ where: { id }, data: expData });

    await db.experienceBullet.deleteMany({ where: { experienceId: id } });
    if (bulletRows.length > 0) {
      await db.experienceBullet.createMany({
        data: bulletRows.map((row) => ({ ...row, experienceId: id }))
      });
    }

    return true;
  });
}

/** False when no such record exists. */
export async function deleteExperience(db: AppDatabase, id: string): Promise<boolean> {
  const result = await db.experience.deleteMany({ where: { id } });
  return result.count > 0;
}

export async function createProject(db: AppDatabase, input: ProjectInput): Promise<string> {
  const projId = crypto.randomUUID();
  const bulletRows = toBulletRows(input.bullets);

  await withTransaction(db, async () => {
    await db.project.create({
      data: { id: projId, profileId: DEFAULT_PROFILE_ID, ...toProjectColumns(input) }
    });

    if (bulletRows.length > 0) {
      await db.projectBullet.createMany({
        data: bulletRows.map((row) => ({ ...row, projectId: projId }))
      });
    }
  });

  return projId;
}

export async function updateProject(
  db: AppDatabase,
  id: string,
  input: ProjectInput
): Promise<boolean> {
  const bulletRows = toBulletRows(input.bullets);

  return withTransaction(db, async () => {
    const existing = await db.project.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return false;

    await db.project.update({ where: { id }, data: toProjectColumns(input) });

    // Bullets are replaced wholesale; ids the client sends are preserved.
    await db.projectBullet.deleteMany({ where: { projectId: id } });
    if (bulletRows.length > 0) {
      await db.projectBullet.createMany({
        data: bulletRows.map((row) => ({ ...row, projectId: id }))
      });
    }

    return true;
  });
}

/** False when no such record exists. */
export async function deleteProject(db: AppDatabase, id: string): Promise<boolean> {
  const result = await db.project.deleteMany({ where: { id } });
  return result.count > 0;
}

export async function createEducation(db: AppDatabase, input: EducationInput): Promise<string> {
  const id = crypto.randomUUID();
  await db.education.create({
    data: {
      id,
      profileId: DEFAULT_PROFILE_ID,
      ...input
    }
  });
  return id;
}

export async function updateEducation(
  db: AppDatabase,
  id: string,
  input: EducationInput
): Promise<boolean> {
  const result = await db.education.updateMany({ where: { id }, data: input });
  return result.count > 0;
}

/** False when no such record exists. */
export async function deleteEducation(db: AppDatabase, id: string): Promise<boolean> {
  const result = await db.education.deleteMany({ where: { id } });
  return result.count > 0;
}

export async function createSkillCategory(
  db: AppDatabase,
  input: SkillCategoryInput
): Promise<string> {
  const id = crypto.randomUUID();
  await db.skillCategory.create({
    data: {
      id,
      profileId: DEFAULT_PROFILE_ID,
      name: input.name,
      skillsJson: JSON.stringify(input.skills),
      sortOrder: input.sortOrder
    }
  });
  return id;
}

export async function updateSkillCategory(
  db: AppDatabase,
  id: string,
  input: SkillCategoryInput
): Promise<boolean> {
  const result = await db.skillCategory.updateMany({
    where: { id },
    data: {
      name: input.name,
      skillsJson: JSON.stringify(input.skills),
      sortOrder: input.sortOrder
    }
  });
  return result.count > 0;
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
    const lockedExperience = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM experiences WHERE id = ${recordId} FOR UPDATE
    `;
    if (lockedExperience[0]) {
      const rows = await db.experienceBullet.findMany({
        where: { experienceId: recordId },
        select: { content: true, sortOrder: true }
      });
      if (hasContent(rows, content)) return true;
      await db.experienceBullet.create({
        data: {
          id: crypto.randomUUID(),
          experienceId: recordId,
          content,
          sortOrder: Math.max(-1, ...rows.map(({ sortOrder }) => sortOrder)) + 1
        }
      });
      return true;
    }

    const lockedProject = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM projects WHERE id = ${recordId} FOR UPDATE
    `;
    if (lockedProject[0]) {
      const rows = await db.projectBullet.findMany({
        where: { projectId: recordId },
        select: { content: true, sortOrder: true }
      });
      if (hasContent(rows, content)) return true;
      await db.projectBullet.create({
        data: {
          id: crypto.randomUUID(),
          projectId: recordId,
          content,
          sortOrder: Math.max(-1, ...rows.map(({ sortOrder }) => sortOrder)) + 1
        }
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
    const locked = await db.$queryRaw<{ id: string; skillsJson: string }[]>`
      SELECT id, skills_json AS "skillsJson" FROM skill_categories WHERE id = ${categoryId} FOR UPDATE
    `;
    const existing = locked[0];
    if (!existing) return false;
    const skills = safeParseStringArray(existing.skillsJson);
    const key = normalizeLookupKey(skill);
    if (skills.some((item) => normalizeLookupKey(item) === key)) return true;
    await db.skillCategory.update({
      where: { id: categoryId },
      data: { skillsJson: JSON.stringify([...skills, skill]) }
    });
    return true;
  });
}

/** False when no such record exists. */
export async function deleteSkillCategory(db: AppDatabase, id: string): Promise<boolean> {
  const result = await db.skillCategory.deleteMany({ where: { id } });
  return result.count > 0;
}

export async function reorderSkillCategories(
  db: AppDatabase,
  categoryIds: string[]
): Promise<boolean> {
  return withTransaction(db, async () => {
    const current = await db.skillCategory.findMany({
      where: { profileId: DEFAULT_PROFILE_ID },
      select: { id: true }
    });
    const currentIds = new Set(current.map(({ id }) => id));
    if (
      categoryIds.length !== current.length ||
      new Set(categoryIds).size !== categoryIds.length ||
      categoryIds.some((id) => !currentIds.has(id))
    ) {
      return false;
    }
    for (const [sortOrder, id] of categoryIds.entries()) {
      await db.skillCategory.updateMany({
        where: { profileId: DEFAULT_PROFILE_ID, id },
        data: { sortOrder }
      });
    }
    return true;
  });
}

export async function createCertification(
  db: AppDatabase,
  input: CertificationInput
): Promise<string> {
  const id = crypto.randomUUID();
  await db.certification.create({
    data: {
      id,
      profileId: DEFAULT_PROFILE_ID,
      ...input
    }
  });
  return id;
}

export async function updateCertification(
  db: AppDatabase,
  id: string,
  input: CertificationInput
): Promise<boolean> {
  const result = await db.certification.updateMany({ where: { id }, data: input });
  return result.count > 0;
}

/** False when no such record exists. */
export async function deleteCertification(db: AppDatabase, id: string): Promise<boolean> {
  const result = await db.certification.deleteMany({ where: { id } });
  return result.count > 0;
}

export async function createLanguage(db: AppDatabase, input: LanguageInput): Promise<string> {
  const id = crypto.randomUUID();
  await db.language.create({
    data: {
      id,
      profileId: DEFAULT_PROFILE_ID,
      ...input
    }
  });
  return id;
}

export async function updateLanguage(
  db: AppDatabase,
  id: string,
  input: LanguageInput
): Promise<boolean> {
  const result = await db.language.updateMany({ where: { id }, data: input });
  return result.count > 0;
}

/** False when no such record exists. */
export async function deleteLanguage(db: AppDatabase, id: string): Promise<boolean> {
  const result = await db.language.deleteMany({ where: { id } });
  return result.count > 0;
}

/**
 * TEMPORARY scaffolding for the SQLite -> Postgres migration (profile backup restore):
 * removes every list section of the Master Profile, keeping its basics. Bullets go
 * with their experience or project through the foreign key cascade.
 */
export async function clearProfileSections(db: AppDatabase): Promise<void> {
  await db.experience.deleteMany({ where: { profileId: DEFAULT_PROFILE_ID } });
  await db.project.deleteMany({ where: { profileId: DEFAULT_PROFILE_ID } });
  await db.education.deleteMany({ where: { profileId: DEFAULT_PROFILE_ID } });
  await db.skillCategory.deleteMany({ where: { profileId: DEFAULT_PROFILE_ID } });
  await db.certification.deleteMany({ where: { profileId: DEFAULT_PROFILE_ID } });
  await db.language.deleteMany({ where: { profileId: DEFAULT_PROFILE_ID } });
}
