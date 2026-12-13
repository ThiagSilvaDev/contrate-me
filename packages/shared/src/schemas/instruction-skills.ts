import { z } from 'zod';
import {
  MAX_INSTRUCTION_SKILL_CONTENT_LENGTH,
  MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH,
  MAX_INSTRUCTION_SKILL_NAME_LENGTH,
  MAX_INSTRUCTION_SKILLS_PER_APPLICATION
} from '../domain/constants.js';

export const InstructionSkillWarningCodeSchema = z.enum([
  'tools',
  'relative-links',
  'bundled-files',
  'code-blocks',
  'name-truncated',
  'description-truncated'
]);

/** Non-blocking notice about SKILL.md parts the app ignores; the body is stored as is. */
export const InstructionSkillWarningSchema = z.object({
  code: InstructionSkillWarningCodeSchema,
  message: z.string()
});

export const InstructionSkillSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(MAX_INSTRUCTION_SKILL_NAME_LENGTH),
  description: z.string().max(MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH),
  body: z.string().min(1),
  /** Enabled skills come preselected when creating an application. */
  enabled: z.boolean(),
  warnings: z.array(InstructionSkillWarningSchema),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const ImportInstructionSkillInputSchema = z.object({
  fileName: z.string().trim().max(255).optional(),
  content: z
    .string()
    .min(1, 'Envie um arquivo .md ou cole o conteúdo da skill.')
    .max(
      MAX_INSTRUCTION_SKILL_CONTENT_LENGTH,
      `A skill passa do limite de ${MAX_INSTRUCTION_SKILL_CONTENT_LENGTH.toLocaleString('pt-BR')} caracteres.`
    )
});

export const UpdateInstructionSkillInputSchema = z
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
export const InstructionSkillIdsSchema = z
  .array(z.string().trim().min(1, 'Skill inválida.'))
  .max(
    MAX_INSTRUCTION_SKILLS_PER_APPLICATION,
    `Escolha no máximo ${MAX_INSTRUCTION_SKILLS_PER_APPLICATION} skills por candidatura.`
  );

/** A skill as frozen on an application at creation time. */
export const AppliedInstructionSkillSnapshotSchema = z.object({
  id: z.string(),
  name: z.string(),
  body: z.string()
});

/** What the review screen shows about the skills an application used. */
export const AppliedInstructionSkillSchema = AppliedInstructionSkillSnapshotSchema.pick({
  id: true,
  name: true
});

export type InstructionSkillWarningCode = z.infer<typeof InstructionSkillWarningCodeSchema>;
export type InstructionSkillWarning = z.infer<typeof InstructionSkillWarningSchema>;
export type InstructionSkill = z.infer<typeof InstructionSkillSchema>;
export type ImportInstructionSkillInput = z.infer<typeof ImportInstructionSkillInputSchema>;
export type UpdateInstructionSkillInput = z.infer<typeof UpdateInstructionSkillInputSchema>;
export type AppliedInstructionSkillSnapshot = z.infer<typeof AppliedInstructionSkillSnapshotSchema>;
export type AppliedInstructionSkill = z.infer<typeof AppliedInstructionSkillSchema>;
