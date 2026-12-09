import { z } from 'zod';
import {
  MAX_INSTRUCTION_SKILL_CONTENT_LENGTH,
  MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH,
  MAX_INSTRUCTION_SKILL_NAME_LENGTH,
  MAX_INSTRUCTION_SKILLS_PER_APPLICATION
} from '../domain/constants.js';

export const SkillWarningCodeSchema = z.enum([
  'tools',
  'relative-links',
  'bundled-files',
  'code-blocks',
  'name-truncated',
  'description-truncated'
]);

/** Non-blocking notice about SKILL.md parts the app ignores; the body is stored as is. */
export const SkillWarningSchema = z.object({
  code: SkillWarningCodeSchema,
  message: z.string()
});

export const InstructionSkillSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(MAX_INSTRUCTION_SKILL_NAME_LENGTH),
  description: z.string().max(MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH),
  body: z.string().min(1),
  /** Enabled skills come preselected when creating an application. */
  enabled: z.boolean(),
  warnings: z.array(SkillWarningSchema),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const ImportSkillInputSchema = z.object({
  fileName: z.string().trim().max(255).optional(),
  content: z
    .string()
    .min(1, 'Envie um arquivo .md ou cole o conteúdo da skill.')
    .max(
      MAX_INSTRUCTION_SKILL_CONTENT_LENGTH,
      `A skill passa do limite de ${MAX_INSTRUCTION_SKILL_CONTENT_LENGTH.toLocaleString('pt-BR')} caracteres.`
    )
});

export const UpdateSkillInputSchema = z
  .object({
    enabled: z.boolean().optional(),
    name: z
      .string()
      .trim()
      .min(1, 'Informe um nome para a skill.')
      .max(
        MAX_INSTRUCTION_SKILL_NAME_LENGTH,
        `O nome da skill pode ter no máximo ${MAX_INSTRUCTION_SKILL_NAME_LENGTH} caracteres.`
      )
      .optional()
  })
  .refine((input) => input.enabled !== undefined || input.name !== undefined, {
    message: 'Nada para atualizar.'
  });

/** Skill IDs chosen for a new application. Absent means the enabled skills. */
export const ApplicationSkillIdsSchema = z
  .array(z.string().trim().min(1, 'Skill inválida.'))
  .max(
    MAX_INSTRUCTION_SKILLS_PER_APPLICATION,
    `Escolha no máximo ${MAX_INSTRUCTION_SKILLS_PER_APPLICATION} skills por candidatura.`
  );

/** A skill as frozen on an application at creation time. */
export const AppliedSkillSnapshotSchema = z.object({
  id: z.string(),
  name: z.string(),
  body: z.string()
});

/** What the review screen shows about the skills an application used. */
export const AppliedSkillSchema = AppliedSkillSnapshotSchema.pick({ id: true, name: true });

export type SkillWarningCode = z.infer<typeof SkillWarningCodeSchema>;
export type SkillWarning = z.infer<typeof SkillWarningSchema>;
export type InstructionSkill = z.infer<typeof InstructionSkillSchema>;
export type ImportSkillInput = z.infer<typeof ImportSkillInputSchema>;
export type UpdateSkillInput = z.infer<typeof UpdateSkillInputSchema>;
export type AppliedSkillSnapshot = z.infer<typeof AppliedSkillSnapshotSchema>;
export type AppliedSkill = z.infer<typeof AppliedSkillSchema>;
