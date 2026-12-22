import { z } from 'zod';
import {
  MAX_BULLET_CONTENT_LENGTH,
  MAX_PROFILE_HEADLINE_LENGTH,
  MAX_PROFILE_SUMMARY_LENGTH,
  MAX_SKILL_LENGTH
} from '../domain/constants.js';

export const ProfileInputSchema = z.object({
  fullName: z.string().trim().min(1, 'Nome completo é obrigatório').max(160),
  headline: z.string().trim().max(MAX_PROFILE_HEADLINE_LENGTH).default(''),
  email: z.string().trim().max(160).default(''),
  phone: z.string().trim().max(60).default(''),
  location: z.string().trim().max(160).default(''),
  linkedinUrl: z.string().trim().max(300).default(''),
  githubUrl: z.string().trim().max(300).default(''),
  portfolioUrl: z.string().trim().max(300).default(''),
  summary: z.string().trim().max(MAX_PROFILE_SUMMARY_LENGTH).default('')
});

export const ProfileSchema = ProfileInputSchema.extend({
  /** Empty until the person fills in a new profile. */
  fullName: z.string(),
  id: z.string(),
  updatedAt: z.string()
});

export const BulletInputSchema = z.object({
  id: z.string().optional(),
  content: z
    .string()
    .trim()
    .min(1, 'Conteúdo do bullet é obrigatório')
    .max(MAX_BULLET_CONTENT_LENGTH),
  sortOrder: z.number().int().min(0).default(0)
});

export const ExperienceBulletInputSchema = BulletInputSchema;

export const ExperienceBulletSchema = ExperienceBulletInputSchema.extend({
  id: z.string(),
  experienceId: z.string()
});

export const ExperienceInputSchema = z.object({
  company: z.string().trim().min(1, 'Empresa é obrigatória').max(160),
  role: z.string().trim().min(1, 'Cargo é obrigatório').max(160),
  subtitle: z.string().trim().max(160).optional(),
  location: z.string().trim().max(160).default(''),
  startDate: z.string().trim().min(1, 'Data de início é obrigatória').max(40),
  endDate: z.string().trim().max(40).default(''),
  isCurrent: z.boolean().default(false),
  sortOrder: z.number().int().min(0).default(0),
  bullets: z.array(ExperienceBulletInputSchema).default([])
});

export const ExperienceSchema = ExperienceInputSchema.extend({
  id: z.string(),
  profileId: z.string(),
  bullets: z.array(ExperienceBulletSchema)
});

export const EducationInputSchema = z.object({
  institution: z.string().trim().min(1, 'Instituição é obrigatória').max(180),
  degree: z.string().trim().min(1, 'Tipo de diploma é obrigatório').max(180),
  fieldOfStudy: z.string().trim().max(180).default(''),
  startDate: z.string().trim().max(40).default(''),
  endDate: z.string().trim().max(40).default(''),
  sortOrder: z.number().int().min(0).default(0)
});

export const EducationSchema = EducationInputSchema.extend({
  id: z.string(),
  profileId: z.string()
});

export const ProjectBulletInputSchema = BulletInputSchema;

export const ProjectBulletSchema = ProjectBulletInputSchema.extend({
  id: z.string(),
  projectId: z.string()
});

export const ProjectInputSchema = z.object({
  name: z.string().trim().min(1, 'Nome do projeto é obrigatório').max(160),
  roleOrContext: z.string().trim().max(160).default(''),
  url: z.string().trim().max(300).default(''),
  repoUrl: z.string().trim().max(300).default(''),
  techStack: z.array(z.string().trim().min(1).max(60)).default([]),
  startDate: z.string().trim().max(40).default(''),
  endDate: z.string().trim().max(40).default(''),
  isCurrent: z.boolean().default(false),
  sortOrder: z.number().int().min(0).default(0),
  bullets: z.array(ProjectBulletInputSchema).default([])
});

export const ProjectSchema = ProjectInputSchema.extend({
  id: z.string(),
  profileId: z.string(),
  bullets: z.array(ProjectBulletSchema)
});

const SkillNameSchema = z.string().trim().min(1).max(MAX_SKILL_LENGTH);

const SkillCategoryFieldsSchema = z.object({
  name: z.string().trim().min(1, 'Categoria é obrigatória').max(100),
  skills: z.array(SkillNameSchema),
  sortOrder: z.number().int().min(0).default(0)
});

export const SkillCategoryInputSchema = SkillCategoryFieldsSchema.extend({
  skills: SkillCategoryFieldsSchema.shape.skills.min(1, 'Adicione ao menos uma habilidade')
});

export const SkillCategoryReorderInputSchema = z.object({
  categoryIds: z.array(z.string().min(1))
});

export const SkillCategorySchema = SkillCategoryFieldsSchema.extend({
  id: z.string(),
  profileId: z.string()
});

export const CertificationInputSchema = z.object({
  name: z.string().trim().min(1, 'Nome da certificação é obrigatório').max(180),
  issuer: z.string().trim().max(160).default(''),
  issueDate: z.string().trim().max(40).default(''),
  url: z.string().trim().max(300).default(''),
  sortOrder: z.number().int().min(0).default(0)
});

export const CertificationSchema = CertificationInputSchema.extend({
  id: z.string(),
  profileId: z.string()
});

export const LanguageInputSchema = z.object({
  name: z.string().trim().min(1, 'Idioma é obrigatório').max(80),
  proficiency: z.string().trim().min(1, 'Nível é obrigatório').max(80),
  sortOrder: z.number().int().min(0).default(0)
});

export const LanguageSchema = LanguageInputSchema.extend({
  id: z.string(),
  profileId: z.string()
});

export const FullProfileSchema = z.object({
  basics: ProfileSchema,
  experiences: z.array(ExperienceSchema),
  educations: z.array(EducationSchema),
  projects: z.array(ProjectSchema),
  skillCategories: z.array(SkillCategorySchema),
  certifications: z.array(CertificationSchema),
  languages: z.array(LanguageSchema)
});

export type ProfileInput = z.infer<typeof ProfileInputSchema>;
export type Profile = z.infer<typeof ProfileSchema>;
export type BulletInput = z.infer<typeof BulletInputSchema>;
export type ExperienceBulletInput = z.infer<typeof ExperienceBulletInputSchema>;
export type ExperienceBullet = z.infer<typeof ExperienceBulletSchema>;
export type ExperienceInput = z.infer<typeof ExperienceInputSchema>;
export type Experience = z.infer<typeof ExperienceSchema>;
export type EducationInput = z.infer<typeof EducationInputSchema>;
export type Education = z.infer<typeof EducationSchema>;
export type ProjectBulletInput = z.infer<typeof ProjectBulletInputSchema>;
export type ProjectBullet = z.infer<typeof ProjectBulletSchema>;
export type ProjectInput = z.infer<typeof ProjectInputSchema>;
export type Project = z.infer<typeof ProjectSchema>;
export type SkillCategoryInput = z.infer<typeof SkillCategoryInputSchema>;
export type SkillCategoryReorderInput = z.infer<typeof SkillCategoryReorderInputSchema>;
export type SkillCategory = z.infer<typeof SkillCategorySchema>;
export type CertificationInput = z.infer<typeof CertificationInputSchema>;
export type Certification = z.infer<typeof CertificationSchema>;
export type LanguageInput = z.infer<typeof LanguageInputSchema>;
export type Language = z.infer<typeof LanguageSchema>;
export type FullProfile = z.infer<typeof FullProfileSchema>;
