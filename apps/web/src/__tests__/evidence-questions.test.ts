import { describe, expect, it } from 'vitest';
import type { EvidenceQuestion, FitRequirement, FullProfile } from '@contrate-me/shared';
import {
  bulletTargets,
  defaultBulletTarget,
  nextOpenQuestion,
  questionContext,
  questionStatus
} from '../features/applications/fit/evidence-questions.js';

const profile = {
  experiences: [
    {
      id: 'exp-1',
      role: 'Backend Dev',
      company: 'Fintech X',
      startDate: '2022-01',
      endDate: '',
      isCurrent: true,
      bullets: []
    }
  ],
  projects: [
    {
      id: 'proj-1',
      name: 'Pulse',
      roleOrContext: 'Projeto pessoal',
      startDate: '',
      endDate: '',
      isCurrent: false,
      bullets: []
    }
  ]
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
    expect(
      targets.map(({ id, kind, title, subtitle, label }) => ({ id, kind, title, subtitle, label }))
    ).toEqual([
      {
        id: 'exp-1',
        kind: 'experience',
        title: 'Backend Dev',
        subtitle: 'Fintech X',
        label: 'Backend Dev · Fintech X'
      },
      {
        id: 'proj-1',
        kind: 'project',
        title: 'Pulse',
        subtitle: 'Projeto pessoal',
        label: 'Projeto Pulse'
      }
    ]);
    expect(targets[0]!.period).not.toBe('');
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

  it('tracks each question status and finds the next open one', () => {
    const suggestion = { kind: 'bullet' as const, text: 'x', note: '', createdAt: '' };
    const list = [
      question({ id: 'q1', addedAt: 'now' }),
      question({ id: 'q2', suggestion }),
      question({ id: 'q3' }),
      question({ id: 'q4' })
    ];
    expect(list.map((item) => questionStatus(item, item.id === 'q3'))).toEqual([
      'added',
      'suggested',
      'skipped',
      'pending'
    ]);
    const skipped = new Set(['q3']);
    expect(nextOpenQuestion(list, skipped)).toBe('q4');
    expect(nextOpenQuestion(list, skipped, 'q4')).toBe('q3');
    expect(nextOpenQuestion(list.slice(0, 2), skipped)).toBeUndefined();
  });
});
