import { describe, expect, it } from 'vitest';
import { basePlan } from '../../services/ai/index.js';
import {
  FLASH,
  mockProfile,
  mockJobAnalysis,
  completion,
  mockService,
  edit,
  editPlan
} from './ai-fixtures.js';

describe('prompt payload order', () => {
  it('sends the profile first and the user message last in a chat edit', async () => {
    const { service, create } = mockService(edit({}), edit({}));
    await editPlan(service, { plan: basePlan(mockProfile), message: 'Encurte.' });
    const keys = Object.keys(JSON.parse(create.mock.calls[0][0].messages[1].content));
    expect(keys[0]).toBe('masterProfile');
    expect(keys.at(-1)).toBe('userMessage');
    expect(keys.indexOf('jobAnalysis')).toBeLessThan(keys.indexOf('currentPlan'));
  });

  it('sends stable fields before the ones each turn changes, for the prompt cache', async () => {
    const { service, create } = mockService(edit({}), edit({}));
    await editPlan(service, {
      plan: basePlan(mockProfile),
      message: 'Encurte.',
      fit: {
        matchScore: 50,
        strategySummary: '',
        assessedAt: '2026-01-01T00:00:00.000Z',
        requirements: []
      },
      questions: [
        {
          id: 'question-1',
          requirementId: 'req-1',
          question: 'Usou Docker?',
          why: 'A vaga pede.',
          answer: 'Sim.'
        }
      ],
      conversation: [{ role: 'user', text: 'Oi' }],
      instructionSkills: [{ name: 'Tom', body: 'Frases curtas.' }]
    });
    const keys = Object.keys(JSON.parse(create.mock.calls[0][0].messages[1].content));
    expect(keys).toEqual([
      'masterProfile',
      'jobAnalysis',
      'timelineEvidence',
      'requirements',
      'instructionSkills',
      'evidenceQuestions',
      'candidateAnswers',
      'currentPlan',
      'resumeSize',
      'conversation',
      'userMessage'
    ]);
  });

  it('sends and tailors the headline of a plan stored without one', async () => {
    const { service, create } = mockService(
      edit({
        headline: {
          proposed: 'Desenvolvedora Backend | Node.js',
          evidenceIds: ['default-profile']
        }
      })
    );
    const { headline: _headline, ...legacy } = basePlan(mockProfile);
    const next = await editPlan(service, { plan: legacy, message: 'Ajuste o título.' });
    const payload = JSON.parse(create.mock.calls[0][0].messages[1].content);
    expect(payload.currentPlan.headline).toMatchObject({ text: 'Desenvolvedora Backend' });
    expect(next.plan!.headline).toMatchObject({
      original: 'Desenvolvedora Backend',
      proposed: 'Desenvolvedora Backend | Node.js',
      decision: 'approved'
    });
  });

  it('sends the profile and timeline before the job when assessing fit', async () => {
    const { service, create } = mockService(completion({ strategySummary: '', assessments: [] }));
    await service.assessFit(mockProfile, mockJobAnalysis, FLASH);
    const keys = Object.keys(JSON.parse(create.mock.calls[0][0].messages[1].content));
    expect(keys).toEqual([
      'masterProfile',
      'timeline',
      'jobAnalysis',
      'timelineEvidence',
      'requirements'
    ]);
  });
});
