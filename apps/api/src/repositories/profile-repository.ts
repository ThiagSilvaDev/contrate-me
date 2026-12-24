import crypto from 'node:crypto';
import { normalizeLookupKey } from '@vitfolio/shared';
import type {
  CertificationInput,
  EducationInput,
  ExperienceInput,
  FullProfile,
  LanguageInput,
  ProfileInput,
  ProjectInput,
  SkillCategoryInput
} from '@vitfolio/shared';
import type { AppDatabase } from '../db/client.js';
import { withTransaction } from '../db/transaction.js';
import { safeParseStringArray } from '../lib/json.js';

interface BulletInput {
  id?: string;
  content: string;
  sortOrder?: number;
}

/**
 * Keeps a client-provided id, so it stays stable across edits, only when the record already
 * has that bullet: any other id is replaced, since it could be in use by someone else.
 * Order defaults to position.
 */
function toBulletRows(bullets: readonly BulletInput[], currentIds: readonly string[] = []) {
  const reusable = new Set(currentIds);
  return bullets.map((bullet, idx) => ({
    id: bullet.id && reusable.delete(bullet.id) ? bullet.id : crypto.randomUUID(),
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

/** Records of one user's profile. Every query by id carries it, so ids of others match nothing. */
const ownedBy = (userId: string) => ({ profile: { userId } });

/** The user's profile, created blank the first time: a sample name could reach a résumé. */
async function ensureProfile(db: AppDatabase, userId: string) {
  const existing = await db.profile.findUnique({ where: { userId } });
  if (existing) return existing;
  await db.profile.createMany({
    data: [{ id: crypto.randomUUID(), userId, fullName: '', updatedAt: new Date().toISOString() }],
    skipDuplicates: true
  });
  return await db.profile.findUniqueOrThrow({ where: { userId } });
}

/** The id applications and profile records of this user hang from. */
export async function getProfileId(db: AppDatabase, userId: string): Promise<string> {
  return (await ensureProfile(db, userId)).id;
}

/** Keeps the profile locked until the transaction ends, so two imports at once take turns. */
export async function lockProfile(db: AppDatabase, userId: string): Promise<void> {
  const profileId = await getProfileId(db, userId);
  await db.$queryRaw`SELECT id FROM profiles WHERE id = ${profileId} FOR UPDATE`;
}

export async function getFullProfile(db: AppDatabase, userId: string): Promise<FullProfile> {
  const profileRow = await ensureProfile(db, userId);

  const sectionOrder = [{ sortOrder: 'asc' }, { id: 'asc' }] as const;

  const expRows = await db.experience.findMany({
    where: { profileId: profileRow.id },
    orderBy: [...sectionOrder],
    include: { bullets: { orderBy: [...sectionOrder] } }
  });

  const projRows = await db.project.findMany({
    where: { profileId: profileRow.id },
    orderBy: [...sectionOrder],
    include: { bullets: { orderBy: [...sectionOrder] } }
  });

  const eduRows = await db.education.findMany({
    where: { profileId: profileRow.id },
    orderBy: [...sectionOrder]
  });

  const skillRows = await db.skillCategory.findMany({
    where: { profileId: profileRow.id },
    orderBy: [...sectionOrder]
  });

  const certRows = await db.certification.findMany({
    where: { profileId: profileRow.id },
    orderBy: [...sectionOrder]
  });

  const langRows = await db.language.findMany({
    where: { profileId: profileRow.id },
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

export async function updateBasicProfile(
  db: AppDatabase,
  userId: string,
  input: ProfileInput
): Promise<void> {
  await db.profile.updateMany({
    where: { id: await getProfileId(db, userId) },
    data: {
      ...input,
      updatedAt: new Date().toISOString()
    }
  });
}

export async function createExperience(
  db: AppDatabase,
  userId: string,
  input: ExperienceInput
): Promise<string> {
  const expId = crypto.randomUUID();
  const { bullets, ...expData } = input;
  const bulletRows = toBulletRows(bullets);

  await withTransaction(db, async () => {
    await db.experience.create({
      data: {
        id: expId,
        profileId: await getProfileId(db, userId),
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
  userId: string,
  id: string,
  input: ExperienceInput
): Promise<boolean> {
  const { bullets, ...expData } = input;

  return withTransaction(db, async () => {
    const existing = await db.experience.findFirst({
      where: { id, ...ownedBy(userId) },
      select: { id: true, bullets: { select: { id: true } } }
    });
    if (!existing) return false;
    const bulletRows = toBulletRows(
      bullets,
      existing.bullets.map((bullet) => bullet.id)
    );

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
export async function deleteExperience(
  db: AppDatabase,
  userId: string,
  id: string
): Promise<boolean> {
  const result = await db.experience.deleteMany({ where: { id, ...ownedBy(userId) } });
  return result.count > 0;
}

export async function createProject(
  db: AppDatabase,
  userId: string,
  input: ProjectInput
): Promise<string> {
  const projId = crypto.randomUUID();
  const bulletRows = toBulletRows(input.bullets);

  await withTransaction(db, async () => {
    await db.project.create({
      data: { id: projId, profileId: await getProfileId(db, userId), ...toProjectColumns(input) }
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
  userId: string,
  id: string,
  input: ProjectInput
): Promise<boolean> {
  return withTransaction(db, async () => {
    const existing = await db.project.findFirst({
      where: { id, ...ownedBy(userId) },
      select: { id: true, bullets: { select: { id: true } } }
    });
    if (!existing) return false;
    const bulletRows = toBulletRows(
      input.bullets,
      existing.bullets.map((bullet) => bullet.id)
    );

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
export async function deleteProject(db: AppDatabase, userId: string, id: string): Promise<boolean> {
  const result = await db.project.deleteMany({ where: { id, ...ownedBy(userId) } });
  return result.count > 0;
}

export async function createEducation(
  db: AppDatabase,
  userId: string,
  input: EducationInput
): Promise<string> {
  const id = crypto.randomUUID();
  await db.education.create({
    data: {
      id,
      profileId: await getProfileId(db, userId),
      ...input
    }
  });
  return id;
}

export async function updateEducation(
  db: AppDatabase,
  userId: string,
  id: string,
  input: EducationInput
): Promise<boolean> {
  const result = await db.education.updateMany({
    where: { id, ...ownedBy(userId) },
    data: input
  });
  return result.count > 0;
}

/** False when no such record exists. */
export async function deleteEducation(
  db: AppDatabase,
  userId: string,
  id: string
): Promise<boolean> {
  const result = await db.education.deleteMany({ where: { id, ...ownedBy(userId) } });
  return result.count > 0;
}

export async function createSkillCategory(
  db: AppDatabase,
  userId: string,
  input: SkillCategoryInput
): Promise<string> {
  const id = crypto.randomUUID();
  await db.skillCategory.create({
    data: {
      id,
      profileId: await getProfileId(db, userId),
      name: input.name,
      skillsJson: JSON.stringify(input.skills),
      sortOrder: input.sortOrder
    }
  });
  return id;
}

export async function updateSkillCategory(
  db: AppDatabase,
  userId: string,
  id: string,
  input: SkillCategoryInput
): Promise<boolean> {
  const result = await db.skillCategory.updateMany({
    where: { id, ...ownedBy(userId) },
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
  userId: string,
  recordId: string,
  content: string
): Promise<boolean> {
  return withTransaction(db, async () => {
    const profileId = await getProfileId(db, userId);
    // The parent row is locked, so two appends at once never take the same position or both add one text.
    const lockedExperience = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM experiences WHERE id = ${recordId} AND profile_id = ${profileId} FOR UPDATE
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
      SELECT id FROM projects WHERE id = ${recordId} AND profile_id = ${profileId} FOR UPDATE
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
  userId: string,
  categoryId: string,
  skill: string
): Promise<boolean> {
  return withTransaction(db, async () => {
    const profileId = await getProfileId(db, userId);
    const locked = await db.$queryRaw<{ id: string; skillsJson: string }[]>`
      SELECT id, skills_json AS "skillsJson" FROM skill_categories
      WHERE id = ${categoryId} AND profile_id = ${profileId} FOR UPDATE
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
export async function deleteSkillCategory(
  db: AppDatabase,
  userId: string,
  id: string
): Promise<boolean> {
  const result = await db.skillCategory.deleteMany({ where: { id, ...ownedBy(userId) } });
  return result.count > 0;
}

export async function reorderSkillCategories(
  db: AppDatabase,
  userId: string,
  categoryIds: string[]
): Promise<boolean> {
  return withTransaction(db, async () => {
    const current = await db.skillCategory.findMany({
      where: ownedBy(userId),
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
        where: { id, ...ownedBy(userId) },
        data: { sortOrder }
      });
    }
    return true;
  });
}

export async function createCertification(
  db: AppDatabase,
  userId: string,
  input: CertificationInput
): Promise<string> {
  const id = crypto.randomUUID();
  await db.certification.create({
    data: {
      id,
      profileId: await getProfileId(db, userId),
      ...input
    }
  });
  return id;
}

export async function updateCertification(
  db: AppDatabase,
  userId: string,
  id: string,
  input: CertificationInput
): Promise<boolean> {
  const result = await db.certification.updateMany({
    where: { id, ...ownedBy(userId) },
    data: input
  });
  return result.count > 0;
}

/** False when no such record exists. */
export async function deleteCertification(
  db: AppDatabase,
  userId: string,
  id: string
): Promise<boolean> {
  const result = await db.certification.deleteMany({ where: { id, ...ownedBy(userId) } });
  return result.count > 0;
}

export async function createLanguage(
  db: AppDatabase,
  userId: string,
  input: LanguageInput
): Promise<string> {
  const id = crypto.randomUUID();
  await db.language.create({
    data: {
      id,
      profileId: await getProfileId(db, userId),
      ...input
    }
  });
  return id;
}

export async function updateLanguage(
  db: AppDatabase,
  userId: string,
  id: string,
  input: LanguageInput
): Promise<boolean> {
  const result = await db.language.updateMany({
    where: { id, ...ownedBy(userId) },
    data: input
  });
  return result.count > 0;
}

/** False when no such record exists. */
export async function deleteLanguage(
  db: AppDatabase,
  userId: string,
  id: string
): Promise<boolean> {
  const result = await db.language.deleteMany({ where: { id, ...ownedBy(userId) } });
  return result.count > 0;
}

/**
 * TEMPORARY scaffolding for the SQLite -> Postgres migration (profile backup restore):
 * removes every list section of the Master Profile, keeping its basics. Bullets go
 * with their experience or project through the foreign key cascade.
 */
export async function clearProfileSections(db: AppDatabase, userId: string): Promise<void> {
  await db.experience.deleteMany({ where: ownedBy(userId) });
  await db.project.deleteMany({ where: ownedBy(userId) });
  await db.education.deleteMany({ where: ownedBy(userId) });
  await db.skillCategory.deleteMany({ where: ownedBy(userId) });
  await db.certification.deleteMany({ where: ownedBy(userId) });
  await db.language.deleteMany({ where: ownedBy(userId) });
}
