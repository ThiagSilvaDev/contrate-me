import { describe, expect, it } from 'vitest';
import { appliedSkillsLabel } from '../features/applications/presentation.js';

describe('applied skills in the review', () => {
  it('lists the skills used by the application', () => {
    expect(
      appliedSkillsLabel({
        appliedSkills: [
          { id: 'a', name: 'Tom direto' },
          { id: 'b', name: 'Foco em resultados' }
        ]
      })
    ).toBe('Skills de IA usadas: Tom direto, Foco em resultados');
  });

  it('shows nothing without skills or for old applications without a snapshot', () => {
    expect(appliedSkillsLabel({ appliedSkills: [] })).toBeNull();
    expect(appliedSkillsLabel({})).toBeNull();
    expect(appliedSkillsLabel({ appliedSkills: [{ id: 'a', name: '  ' }] })).toBeNull();
  });
});
