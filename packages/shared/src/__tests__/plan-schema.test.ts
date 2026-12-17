import { describe, expect, it } from 'vitest';
import {
  FitAssessmentSchema,
  HeadlineProposalSchema,
  JobAnalysisSchema,
  TailoringPlanSchema
} from '../index.js';

/** The smallest plan an older version of the app could have stored. */
const legacyPlan = { matchScore: 72, summary: { original: 'Resumo antigo.' } };

describe('stored tailoring plans', () => {
  it('parses a plan stored with refinementHistory and drops the field', () => {
    const stored = {
      ...legacyPlan,
      refinementHistory: [
        { instruction: 'Encurte o resumo', appliedAt: '2025-01-01T00:00:00.000Z', note: '' }
      ]
    };

    const result = TailoringPlanSchema.safeParse(stored);

    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty('refinementHistory');
  });

  it('fills defaults for a legacy plan without the optional fields', () => {
    const plan = TailoringPlanSchema.parse(legacyPlan);

    expect(plan).toEqual({
      matchScore: 72,
      strengths: [],
      gaps: [],
      strategySummary: '',
      summary: {
        included: true,
        original: 'Resumo antigo.',
        proposed: '',
        reason: '',
        decision: 'approved',
        finalText: ''
      },
      experiences: [],
      projects: [],
      skillCategories: [],
      selectedEducationIds: [],
      selectedCertificationIds: [],
      selectedLanguageIds: []
    });
    // A plan stored before the headline proposal keeps no headline item.
    expect(plan.headline).toBeUndefined();
    expect(plan.sectionOrder).toBeUndefined();
    expect(plan.resumeEdits).toBeUndefined();
  });

  it('fills defaults inside legacy records, bullets and skill categories', () => {
    const plan = TailoringPlanSchema.parse({
      ...legacyPlan,
      experiences: [
        {
          id: 'exp-1',
          company: 'ACME',
          role: 'Dev',
          period: '2020 – 2024',
          bullets: [{ id: 'b-1', original: 'Fiz X.', proposed: 'Fiz X e Y.', finalText: 'Fiz X.' }]
        }
      ],
      skillCategories: [{ id: 'sk-1', name: 'Linguagens' }]
    });

    expect(plan.experiences[0]).toMatchObject({ included: true, reason: '' });
    expect(plan.experiences[0]?.bullets[0]).toMatchObject({
      included: true,
      decision: 'approved',
      reason: ''
    });
    expect(plan.skillCategories[0]).toMatchObject({
      originalSkills: [],
      proposedSkills: [],
      included: true,
      reason: ''
    });
  });

  it('rejects a plan without a score or a summary, and a score out of range', () => {
    const missing = TailoringPlanSchema.safeParse({});
    expect(missing.error?.issues.map(({ path }) => path.join('.')).sort()).toEqual([
      'matchScore',
      'summary'
    ]);

    const outOfRange = TailoringPlanSchema.safeParse({ ...legacyPlan, matchScore: 101 });
    expect(outOfRange.error?.issues.map(({ path }) => path.join('.'))).toEqual(['matchScore']);
  });

  it('keeps the headline always included, whatever was stored', () => {
    expect(HeadlineProposalSchema.parse({ included: false }).included).toBe(true);
    expect(HeadlineProposalSchema.parse({}).included).toBe(true);
  });
});

describe('stored job analyses and diagnoses', () => {
  it('reads requirements stored as plain strings and drops an invalid minYears', () => {
    const analysis = JobAnalysisSchema.parse({
      title: 'Dev',
      mustHaveRequirements: ['TypeScript', { text: 'Node.js', minYears: 3 }],
      niceToHaveRequirements: [{ text: 'Go', minYears: -1 }]
    });

    expect(analysis.mustHaveRequirements).toEqual([
      { text: 'TypeScript', minYears: undefined },
      { text: 'Node.js', minYears: 3 }
    ]);
    expect(analysis.niceToHaveRequirements).toEqual([{ text: 'Go', minYears: undefined }]);
    expect(analysis).toMatchObject({ company: '', eligibility: [], technologies: [] });
  });

  it('defaults the focus and note of requirements in older diagnoses', () => {
    const fit = FitAssessmentSchema.parse({
      matchScore: 50,
      assessedAt: '2025-01-01T00:00:00.000Z',
      requirements: [
        { id: 'r-1', text: 'SQL', priority: 'required', status: 'missing', evidenceIds: [] }
      ]
    });

    expect(fit.requirements[0]).toMatchObject({ focus: 'normal', note: '' });
    expect(fit.strategySummary).toBe('');
  });
});
