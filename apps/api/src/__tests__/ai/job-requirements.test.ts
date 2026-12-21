import { describe, expect, it } from 'vitest';
import { JobAnalysisSchema } from '@contrate-me/shared';
import { jobRequirements } from '../../services/ai/index.js';

describe('job requirements', () => {
  it('reads legacy string requirements and never scores eligibility', () => {
    const legacy = JobAnalysisSchema.parse({
      title: 'Dev',
      mustHaveRequirements: ['Node.js', 'Regime presencial'],
      niceToHaveRequirements: ['node.js', 'Docker']
    });
    expect(legacy.eligibility).toEqual([]);
    expect(jobRequirements({ ...legacy, eligibility: ['CNH categoria B'] })).toEqual([
      { id: 'requirement-1', text: 'Node.js', priority: 'required' },
      { id: 'requirement-2', text: 'Docker', priority: 'preferred' }
    ]);
  });
});
