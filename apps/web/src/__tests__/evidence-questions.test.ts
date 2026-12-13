import { describe, expect, it } from 'vitest';
import type { EvidenceQuestion, FitRequirement, FullProfile } from '@contrate-me/shared';
import {
  bulletTargets,
  defaultBulletTarget,
  questionContext,
  skillSuggestion
} from '../features/applications/fit/evidence-questions.js';

const profile = {
  experiences: [{ id: 'exp-1', role: 'Backend Dev', company: 'Fintech X', bullets: [] }],
  projects: [{ id: 'proj-1', name: 'Pulse', bullets: [] }]
} as unknown as FullProfile;

const requirements: FitRequirement[] = [
  {
    id: 'req-1',
    text: 'Docker',
    priority: 'required',
    status: 'missing',
    evidenceIds: [],
    focus: 'normal',
    note: ''
  },
  {
    id: 'req-2',
    text: 'Node.js',
    priority: 'required',
    status: 'supported',
    evidenceIds: ['exp-1'],
    focus: 'normal',
    note: ''
  }
];

const question = (fields: Partial<EvidenceQuestion>): EvidenceQuestion => ({
  id: 'question-1',
  question: 'Pergunta?',
  why: '',
  answer: '',
  ...fields
});

describe('evidence questions helpers', () => {
  const targets = bulletTargets(profile);

  it('lists experiences and projects as bullet targets and defaults to the cited record', () => {
    expect(targets).toEqual([
      { id: 'exp-1', label: 'Backend Dev · Fintech X' },
      { id: 'proj-1', label: 'Projeto Pulse' }
    ]);
    expect(defaultBulletTarget(question({ recordId: 'proj-1' }), targets)).toBe('proj-1');
    expect(defaultBulletTarget(question({ requirementId: 'req-1' }), targets)).toBe('exp-1');
  });

  it('describes the requirement and record a question refers to', () => {
    expect(
      questionContext(
        question({ requirementId: 'req-2', recordId: 'exp-1' }),
        requirements,
        targets
      )
    ).toEqual(['Requisito: Node.js', 'Backend Dev · Fintech X']);
  });

  it('suggests a skill only for requirements the profile does not prove', () => {
    expect(skillSuggestion(question({ requirementId: 'req-1' }), requirements)).toBe('Docker');
    expect(skillSuggestion(question({ requirementId: 'req-2' }), requirements)).toBeNull();
    expect(skillSuggestion(question({ recordId: 'exp-1' }), requirements)).toBeNull();
  });
});
