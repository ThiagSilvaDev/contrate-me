import type { ImportSkillInput, InstructionSkill, UpdateSkillInput } from '@contrate-me/shared';
import { patchJson, postJson, request } from './http.js';

const skillPath = (id: string) => `/api/skills/${encodeURIComponent(id)}`;

export const skillsApi = {
  listInstructionSkills: () => request<InstructionSkill[]>('/api/skills'),
  importInstructionSkill: (payload: ImportSkillInput) =>
    postJson<InstructionSkill>('/api/skills', payload),
  updateInstructionSkill: (id: string, payload: UpdateSkillInput) =>
    patchJson<InstructionSkill>(skillPath(id), payload),
  deleteInstructionSkill: (id: string) =>
    request<{ ok: boolean }>(skillPath(id), { method: 'DELETE' })
};
