import { describe, expect, it, vi } from 'vitest';
import type OpenAI from 'openai';
import type { JobAnalysis } from '@contrate-me/shared';
import { basePlan, AiService } from '../../services/ai/index.js';
import { FLASH, mockProfile, mockJobAnalysis, completion, edit, editPlan } from './ai-fixtures.js';

describe('timeline evidence', () => {
  // exp-1 runs from "2022" (year only) to now: 4 whole years as a lower bound.
  function serviceAt(...responses: ReturnType<typeof completion>[]) {
    const create = vi.fn();
    for (const response of responses) create.mockResolvedValueOnce(response);
    const service = new AiService({
      getApiKey: () => 'sk-test',
      baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
      clientFactory: () =>
        ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>,
      now: () => new Date(2026, 11, 4)
    });
    return { service, create };
  }

  const yearsSummary =
    'Desenvolvedora backend com 4 anos de experiência em APIs Node.js e PostgreSQL.';

  it('sends computed years in every proposal and chat edit call', async () => {
    const { service, create } = serviceAt(
      completion({ assessments: [] }),
      completion({}),
      completion({}),
      edit({}),
      edit({})
    );
    const fit = await service.assessFit(mockProfile, mockJobAnalysis, FLASH);
    await service.proposeTailoring(
      { profile: mockProfile, jobAnalysis: mockJobAnalysis, fit },
      FLASH
    );
    await editPlan(service, { plan: basePlan(mockProfile), message: 'Encurte.' });
    const expected = [
      {
        id: 'timeline-total',
        text: '4 anos de experiência profissional (4 years of professional experience)',
        years: 4
      },
      {
        id: 'timeline-node-js',
        text: '4 anos de experiência com Node.js (4 years of experience with Node.js)',
        years: 4
      },
      {
        id: 'timeline-postgresql',
        text: '4 anos de experiência com PostgreSQL (4 years of experience with PostgreSQL)',
        years: 4
      }
    ];
    for (const call of create.mock.calls) {
      expect(JSON.parse(call[0].messages[1].content).timelineEvidence).toEqual(expected);
    }
  });

  it('accepts a summary that cites the computed years', async () => {
    const { service } = serviceAt(
      completion({
        assessments: [],
        summary: { proposed: yearsSummary, evidenceIds: ['timeline-total', 'b-1'] }
      })
    );
    const plan = await service.proposeTailoring(
      { profile: mockProfile, jobAnalysis: mockJobAnalysis },
      FLASH
    );
    expect(plan.summary.finalText).toBe(yearsSummary);
  });

  it('rejects years that are uncited or differ from the computed number', async () => {
    const { service, create } = serviceAt(
      edit({
        summary: { proposed: yearsSummary, evidenceIds: ['b-1'] }
      }),
      edit({
        summary: {
          proposed: yearsSummary.replace('4 anos', '5 anos'),
          evidenceIds: ['timeline-total', 'b-1']
        }
      })
    );
    const result = await editPlan(service, {
      plan: basePlan(mockProfile),
      message: 'Cite meus anos de experiência.'
    });
    expect(create.mock.calls[1][0].messages.at(-1).content).toContain(
      '- summary: numbers missing from the cited sources: "4"'
    );
    expect(result.rejections).toEqual([expect.objectContaining({ id: 'summary' })]);
    expect(result.plan).toBeUndefined();
  });

  it('rejects a bullet that cites the computed years', async () => {
    const { service, create } = serviceAt(
      edit({
        experiences: [
          {
            id: 'exp-1',
            bullets: [
              {
                id: 'b-1',
                proposed: 'Construiu APIs em Node.js e PostgreSQL por 4 anos.',
                evidenceIds: ['b-1', 'timeline-node-js']
              }
            ]
          }
        ]
      }),
      edit({})
    );
    const result = await editPlan(service, {
      plan: basePlan(mockProfile),
      message: 'Cite meus anos com Node.js.'
    });
    expect(create.mock.calls[1][0].messages.at(-1).content).toContain(
      '- b-1: empty evidenceIds or IDs outside the sources allowed for this item'
    );
    expect(result.rejections).toEqual([expect.objectContaining({ id: 'b-1' })]);
    expect(result.plan).toBeUndefined();
  });

  it('lets assessments support a duration requirement with computed years', async () => {
    const { service } = serviceAt(
      completion({
        assessments: [
          { id: 'requirement-1', status: 'supported', evidenceIds: ['timeline-node-js'] }
        ]
      })
    );
    const fit = await service.assessFit(
      mockProfile,
      { ...mockJobAnalysis, mustHaveRequirements: [{ text: '3 anos de Node.js' }] },
      FLASH
    );
    expect(fit.requirements[0]).toMatchObject({
      status: 'supported',
      evidenceIds: ['timeline-node-js']
    });
  });
  it('caps a supported requirement when the cited years fall short of minYears', async () => {
    const supported = { status: 'supported' as const, evidenceIds: ['timeline-node-js', 'b-1'] };
    const { service } = serviceAt(
      completion({
        assessments: [
          { id: 'requirement-1', ...supported, note: 'Quatro anos de Node.js.' },
          { id: 'requirement-2', ...supported },
          { id: 'requirement-3', status: 'supported', evidenceIds: ['b-1'] },
          { id: 'requirement-4', status: 'partial', evidenceIds: ['timeline-node-js'] }
        ]
      })
    );
    const fit = await service.assessFit(
      mockProfile,
      {
        ...mockJobAnalysis,
        mustHaveRequirements: [
          { text: 'Node.js', minYears: 5 },
          { text: 'Node.js avançado', minYears: 4 },
          // No cited timeline item: the app does not infer years the model did not cite.
          { text: 'PostgreSQL', minYears: 10 },
          // Never upgraded: the cited years meet minYears, but the model said partial.
          { text: 'Node.js com AWS', minYears: 2 }
        ],
        niceToHaveRequirements: []
      },
      FLASH
    );
    expect(fit.requirements.map(({ status }) => status)).toEqual([
      'partial',
      'supported',
      'supported',
      'partial'
    ]);
    // The evidence and note still apply to the capped requirement.
    expect(fit.requirements[0]).toMatchObject({
      evidenceIds: ['timeline-node-js', 'b-1'],
      note: 'Quatro anos de Node.js.'
    });
  });

  it('keeps minYears in the requirements sent to the model and leaves eligibility unscored', async () => {
    const { service, create } = serviceAt(
      completion({
        assessments: [{ id: 'requirement-1', status: 'supported', evidenceIds: ['b-1'] }]
      })
    );
    const job: JobAnalysis = {
      ...mockJobAnalysis,
      mustHaveRequirements: [{ text: 'Node.js', minYears: 3 }],
      niceToHaveRequirements: [],
      eligibility: ['CNH categoria B', 'Inglês fluente']
    };
    const fit = await service.assessFit(mockProfile, job, FLASH);
    expect(JSON.parse(create.mock.calls[0][0].messages[1].content).requirements).toEqual([
      { id: 'requirement-1', text: 'Node.js', priority: 'required', minYears: 3 }
    ]);
    expect(fit.requirements.map(({ text }) => text)).toEqual(['Node.js']);
    expect(fit.matchScore).toBe(100);
  });
});
