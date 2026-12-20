// TEMPORARY scaffolding for the SQLite -> Postgres migration: a database-agnostic
// backup of the Master Profile. Intentionally excludes AI usage records (`ai_calls`).
// Delete this file (and its API/web consumers) once the migration is done.
import { z } from 'zod';
import {
  BulletInputSchema,
  CertificationInputSchema,
  EducationInputSchema,
  ExperienceInputSchema,
  LanguageInputSchema,
  ProfileInputSchema,
  ProjectInputSchema,
  SkillCategorySchema
} from './profile.js';

export const PROFILE_BACKUP_FORMAT_VERSION = 1;

/** Bullets carry no database ids: order comes from `sortOrder`. Unknown keys are stripped. */
const BackupBulletSchema = BulletInputSchema.omit({ id: true });

export const ProfileBackupSchema = z.object({
  formatVersion: z.literal(PROFILE_BACKUP_FORMAT_VERSION),
  exportedAt: z.string(),
  basics: ProfileInputSchema,
  experiences: z.array(
    ExperienceInputSchema.extend({ bullets: z.array(BackupBulletSchema).default([]) })
  ),
  educations: z.array(EducationInputSchema),
  projects: z.array(
    ProjectInputSchema.extend({ bullets: z.array(BackupBulletSchema).default([]) })
  ),
  // A stored category may hold no skills, so the backup accepts an empty list.
  skillCategories: z.array(SkillCategorySchema.omit({ id: true, profileId: true })),
  certifications: z.array(CertificationInputSchema),
  languages: z.array(LanguageInputSchema)
});

export type ProfileBackup = z.infer<typeof ProfileBackupSchema>;
