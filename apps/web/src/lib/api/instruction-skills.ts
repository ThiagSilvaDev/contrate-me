import type {
  ImportInstructionSkillInput,
  InstructionSkill,
  UpdateInstructionSkillInput
} from '@contrate-me/shared';
import { patchJson, postJson, request } from './http.js';

const instructionSkillPath = (id: string) => `/api/instruction-skills/${encodeURIComponent(id)}`;

export const instructionSkillsApi = {
  listInstructionSkills: () => request<InstructionSkill[]>('/api/instruction-skills'),
  importInstructionSkill: (payload: ImportInstructionSkillInput) =>
    postJson<InstructionSkill>('/api/instruction-skills', payload),
  updateInstructionSkill: (id: string, payload: UpdateInstructionSkillInput) =>
    patchJson<InstructionSkill>(instructionSkillPath(id), payload),
  deleteInstructionSkill: (id: string) =>
    request<{ ok: boolean }>(instructionSkillPath(id), { method: 'DELETE' })
};
