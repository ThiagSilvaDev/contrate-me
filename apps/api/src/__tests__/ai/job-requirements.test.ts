import { describe, expect, it } from 'vitest';
import { JobAnalysisSchema } from '@contrate-me/shared';
import { evaluateFit, jobRequirements, projectProfile } from '../../services/ai/index.js';
import { mockProfile } from './ai-fixtures.js';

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

  it('caps supported to partial only when cited timeline years are below minYears', () => {
    const profile = projectProfile(mockProfile);
    const timeline = [{ id: 'timeline-total', text: '2 anos', years: 2 }];
    const requirements = [
      { id: 'requirement-1', text: 'Backend', priority: 'required' as const, minYears: 3 },
      { id: 'requirement-2', text: 'APIs', priority: 'required' as const, minYears: 2 }
    ];
    const { requirements: scored, matchScore } = evaluateFit(
      requirements,
      requirements.map(({ id }) => ({
        id,
        status: 'supported' as const,
        evidenceIds: ['timeline-total', 'b-1']
      })),
      profile,
      { timeline }
    );
    expect(scored.map(({ status }) => status)).toEqual(['partial', 'supported']);
    expect(matchScore).toBe(75);
  });
});
