import { z } from 'zod';
import { MAX_CV_TEXT_LENGTH, MIN_CV_TEXT_LENGTH } from '../domain/constants.js';
import {
  BulletInputSchema,
  CertificationInputSchema,
  EducationInputSchema,
  ExperienceInputSchema,
  LanguageInputSchema,
  ProfileInputSchema,
  ProjectInputSchema,
  SkillCategoryInputSchema
} from './profile.js';

/*
 * Importing an existing CV into the Master Profile. The draft is what the AI and the app
 * found in the text, so any field may be empty; the input is what the person reviewed, with
 * the same rules as the rest of the profile.
 */

/** `POST /api/profile/import/draft`: the text of the CV. The file itself never leaves the browser. */
export const ImportCvTextInputSchema = z.object({
  text: z
    .string()
    .trim()
    .min(MIN_CV_TEXT_LENGTH, 'O texto está muito curto. Cole o currículo inteiro.')
    .max(
      MAX_CV_TEXT_LENGTH,
      `O texto passa de ${MAX_CV_TEXT_LENGTH / 1000} mil caracteres. Cole só as partes mais importantes.`
    )
});
export type ImportCvTextInput = z.infer<typeof ImportCvTextInputSchema>;

/** The fields of an item whose value the part of the CV about it does not have, to be checked. */
const UnverifiedFieldsSchema = z.array(z.string());

const ImportedBulletSchema = z.object({
  content: z.string(),
  /** Numbers and words of the bullet that the CV does not have. */
  unverified: z.array(z.string()),
  /** Those the CV has, but not in the part about this item. */
  elsewhere: z.array(z.string())
});

export const ImportedBasicsSchema = z.object({
  fullName: z.string(),
  headline: z.string(),
  email: z.string(),
  phone: z.string(),
  location: z.string(),
  linkedinUrl: z.string(),
  githubUrl: z.string(),
  portfolioUrl: z.string(),
  summary: z.string(),
  unverified: UnverifiedFieldsSchema
});

export const ImportedExperienceSchema = z.object({
  company: z.string(),
  role: z.string(),
  location: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  isCurrent: z.boolean(),
  bullets: z.array(ImportedBulletSchema),
  unverified: UnverifiedFieldsSchema
});

export const ImportedProjectSchema = z.object({
  name: z.string(),
  roleOrContext: z.string(),
  url: z.string(),
  repoUrl: z.string(),
  techStack: z.array(z.string()),
  startDate: z.string(),
  endDate: z.string(),
  isCurrent: z.boolean(),
  bullets: z.array(ImportedBulletSchema),
  unverified: UnverifiedFieldsSchema
});

export const ImportedEducationSchema = z.object({
  institution: z.string(),
  degree: z.string(),
  fieldOfStudy: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  unverified: UnverifiedFieldsSchema
});

export const ImportedSkillCategorySchema = z.object({
  name: z.string(),
  skills: z.array(z.string())
});

export const ImportedCertificationSchema = z.object({
  name: z.string(),
  issuer: z.string(),
  issueDate: z.string(),
  url: z.string(),
  unverified: UnverifiedFieldsSchema
});

export const ImportedLanguageSchema = z.object({
  name: z.string(),
  proficiency: z.string(),
  unverified: UnverifiedFieldsSchema
});

/** Answer of `POST /api/profile/import/draft`. Nothing in it is stored yet. */
export const ProfileImportDraftSchema = z.object({
  basics: ImportedBasicsSchema,
  experiences: z.array(ImportedExperienceSchema),
  projects: z.array(ImportedProjectSchema),
  skillCategories: z.array(ImportedSkillCategorySchema),
  educations: z.array(ImportedEducationSchema),
  certifications: z.array(ImportedCertificationSchema),
  languages: z.array(ImportedLanguageSchema),
  /** Web addresses of the CV that no item uses, so none is lost without a word. */
  unusedLinks: z.array(z.string()),
  /** What the AI answered that is not in the CV, and was left out. */
  leftOut: z.array(z.string())
});

/** Contact and summary fields that an import can fill. */
export const PROFILE_BASIC_FIELDS = [
  'fullName',
  'headline',
  'email',
  'phone',
  'location',
  'linkedinUrl',
  'githubUrl',
  'portfolioUrl',
  'summary'
] as const satisfies readonly (keyof z.infer<typeof ProfileInputSchema>)[];
export type ProfileBasicField = (typeof PROFILE_BASIC_FIELDS)[number];

/** Far more than any CV within the text limit has. */
const MAX_ITEMS = 100;
const MAX_BULLETS = 100;
const MAX_SKILLS = 300;

const BulletTextsSchema = z.array(BulletInputSchema.shape.content).max(MAX_BULLETS).default([]);

/** `POST /api/profile/import`: what the person kept, in the order of the CV. */
export const ProfileImportInputSchema = z.object({
  /** Fills the fields the profile has empty; the others need to be in `replaceBasics`. */
  basics: ProfileInputSchema.partial().default({}),
  replaceBasics: z.array(z.enum(PROFILE_BASIC_FIELDS)).default([]),
  experiences: z
    .array(ExperienceInputSchema.omit({ sortOrder: true }).extend({ bullets: BulletTextsSchema }))
    .max(MAX_ITEMS)
    .default([]),
  projects: z
    .array(ProjectInputSchema.omit({ sortOrder: true }).extend({ bullets: BulletTextsSchema }))
    .max(MAX_ITEMS)
    .default([]),
  skillCategories: z
    .array(
      SkillCategoryInputSchema.omit({ sortOrder: true }).extend({
        skills: SkillCategoryInputSchema.shape.skills.max(MAX_SKILLS)
      })
    )
    .max(MAX_ITEMS)
    .default([]),
  educations: z
    .array(EducationInputSchema.omit({ sortOrder: true }))
    .max(MAX_ITEMS)
    .default([]),
  certifications: z
    .array(CertificationInputSchema.omit({ sortOrder: true }))
    .max(MAX_ITEMS)
    .default([]),
  languages: z
    .array(LanguageInputSchema.omit({ sortOrder: true }))
    .max(MAX_ITEMS)
    .default([])
});

export type ImportedBullet = z.infer<typeof ImportedBulletSchema>;
export type ImportedBasics = z.infer<typeof ImportedBasicsSchema>;
export type ImportedExperience = z.infer<typeof ImportedExperienceSchema>;
export type ImportedProject = z.infer<typeof ImportedProjectSchema>;
export type ImportedEducation = z.infer<typeof ImportedEducationSchema>;
export type ImportedSkillCategory = z.infer<typeof ImportedSkillCategorySchema>;
export type ImportedCertification = z.infer<typeof ImportedCertificationSchema>;
export type ImportedLanguage = z.infer<typeof ImportedLanguageSchema>;
export type ProfileImportDraft = z.infer<typeof ProfileImportDraftSchema>;
export type ProfileImportInput = z.infer<typeof ProfileImportInputSchema>;
