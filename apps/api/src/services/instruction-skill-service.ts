import {
  MAX_SAVED_INSTRUCTION_SKILLS,
  parseInstructionSkillMarkdown,
  type ImportInstructionSkillInput,
  type InstructionSkill,
  type UpdateInstructionSkillInput
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import * as skillRepo from '../repositories/instruction-skill-repository.js';

const NOT_FOUND_MESSAGE = 'Skill não encontrada';

/** The saved writing preferences (instruction skills) the user imports as Markdown. */
export class InstructionSkillService {
  constructor(private readonly db: AppDatabase) {}

  async list(): Promise<InstructionSkill[]> {
    return await skillRepo.listInstructionSkills(this.db);
  }

  async import(input: ImportInstructionSkillInput): Promise<InstructionSkill> {
    if ((await skillRepo.countInstructionSkills(this.db)) >= MAX_SAVED_INSTRUCTION_SKILLS) {
      throw new HttpError(
        400,
        `Você já tem ${MAX_SAVED_INSTRUCTION_SKILLS} skills salvas. Exclua uma antes de importar outra.`
      );
    }
    const parsed = parseInstructionSkillMarkdown(input.content, input.fileName);
    if (!parsed.ok) {
      throw new HttpError(400, parsed.error);
    }
    return await skillRepo.createInstructionSkill(this.db, parsed.skill);
  }

  async update(id: string, input: UpdateInstructionSkillInput): Promise<InstructionSkill> {
    const skill = await skillRepo.updateInstructionSkill(this.db, id, input);
    if (!skill) {
      throw new HttpError(404, NOT_FOUND_MESSAGE);
    }
    return skill;
  }

  async remove(id: string): Promise<void> {
    if (!(await skillRepo.deleteInstructionSkill(this.db, id))) {
      throw new HttpError(404, NOT_FOUND_MESSAGE);
    }
  }
}
