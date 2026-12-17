import { describe, expect, it } from 'vitest';
import { appliedInstructionSkillsLabel } from '../../features/applications/presentation.js';

describe('applied skills in the review', () => {
  it('lists the skills used by the application', () => {
    expect(
      appliedInstructionSkillsLabel({
        appliedInstructionSkills: [
          { id: 'a', name: 'Tom direto' },
          { id: 'b', name: 'Foco em resultados' }
        ]
      })
    ).toBe('Skills de IA usadas: Tom direto, Foco em resultados');
  });

  it('shows nothing without skills or for old applications without a snapshot', () => {
    expect(appliedInstructionSkillsLabel({ appliedInstructionSkills: [] })).toBeNull();
    expect(appliedInstructionSkillsLabel({})).toBeNull();
    expect(
      appliedInstructionSkillsLabel({ appliedInstructionSkills: [{ id: 'a', name: '  ' }] })
    ).toBeNull();
  });
});
