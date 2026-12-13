import { MAX_INSTRUCTION_SKILLS_PER_APPLICATION, type InstructionSkill } from '@contrate-me/shared';

/** Same pt-BR message the API returns when more than the allowed skills are sent. */
export const INSTRUCTION_SKILL_SELECTION_LIMIT_MESSAGE = `Escolha no máximo ${MAX_INSTRUCTION_SKILLS_PER_APPLICATION} skills por candidatura.`;

type InstructionSkillRef = Pick<InstructionSkill, 'id' | 'enabled'>;

/** Pre-selects the active skills in list order, capped like the API default. */
export function defaultInstructionSkillSelection(skills: readonly InstructionSkillRef[]): string[] {
  return skills
    .filter((skill) => skill.enabled)
    .slice(0, MAX_INSTRUCTION_SKILLS_PER_APPLICATION)
    .map((skill) => skill.id);
}

/** Checks or unchecks one skill; refuses to go past the per-application limit. */
export function toggleInstructionSkillSelection(
  selected: readonly string[],
  id: string,
  checked: boolean
): { selected: string[]; blocked: boolean } {
  if (!checked) return { selected: selected.filter((item) => item !== id), blocked: false };
  if (selected.includes(id)) return { selected: [...selected], blocked: false };
  if (selected.length >= MAX_INSTRUCTION_SKILLS_PER_APPLICATION) {
    return { selected: [...selected], blocked: true };
  }
  return { selected: [...selected, id], blocked: false };
}

/** The instructionSkillIds to send: chosen ids that still exist, in the saved list order. */
export function selectedInstructionSkillIds(
  skills: readonly InstructionSkillRef[],
  selected: readonly string[]
): string[] {
  return skills.filter((skill) => selected.includes(skill.id)).map((skill) => skill.id);
}
