import { describe, expect, it } from 'vitest';
import type { FitRequirement } from '@contrate-me/shared';
import {
  hasAnswersOutsideProfile,
  requirementGroups
} from '../../features/chat/panel/fit-presentation.js';

const analysis = {
  mustHaveRequirements: [{ text: 'Node.js', minYears: 3 }, { text: 'AWS' }],
  niceToHaveRequirements: [{ text: 'Go' }]
};

const requirement = (
  id: string,
  text: string,
  priority: FitRequirement['priority'] = 'required'
): FitRequirement => ({
  id,
  text,
  priority,
  status: 'supported',
  evidenceIds: [],
  focus: 'normal',
  note: ''
});

describe('requirementGroups', () => {
  it('lists the job analysis while there is no diagnosis', () => {
    const groups = requirementGroups(analysis, null);
    expect(groups.map(({ title }) => title)).toEqual(['Obrigatórios', 'Desejáveis']);
    expect(groups[0]!.rows.map(({ text, minYears }) => [text, minYears])).toEqual([
      ['Node.js', 3],
      ['AWS', undefined]
    ]);
    expect(groups[0]!.rows[0]!.assessment).toBeNull();
  });

  it('lists each diagnosed requirement once, with the years of the analysis', () => {
    const groups = requirementGroups(analysis, {
      requirements: [requirement('r1', 'node.js '), requirement('r2', 'AWS')]
    });
    expect(groups).toHaveLength(1);
    expect(groups[0]!.rows).toMatchObject([
      { key: 'r1', minYears: 3, assessment: { status: 'supported' } },
      { key: 'r2', minYears: undefined }
    ]);
  });
});

describe('hasAnswersOutsideProfile', () => {
  it('counts only answers not added to the profile', () => {
    const set = (answer: string, addedAt?: string) => ({
      generatedAt: '',
      questions: [{ id: 'q', question: 'A?', why: '', answer, addedAt }]
    });
    expect(hasAnswersOutsideProfile(null)).toBe(false);
    expect(hasAnswersOutsideProfile(set('  '))).toBe(false);
    expect(hasAnswersOutsideProfile(set('Sim', '2026-12-01'))).toBe(false);
    expect(hasAnswersOutsideProfile(set('Sim'))).toBe(true);
  });
});
