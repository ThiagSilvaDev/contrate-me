import { describe, expect, it } from 'vitest';
import { applyManualPlanEdit, diffPlans, type TailoringPlan } from '@contrate-me/shared';

const text = (value: string, included = true) => ({
  included,
  original: value,
  proposed: value,
  finalText: value,
  decision: 'approved' as const,
  reason: ''
});

const plan: TailoringPlan = {
  matchScore: 80,
  strengths: [],
  gaps: [],
  strategySummary: '',
  summary: text('Resumo original.'),
  headline: { ...text('Dev'), included: true },
  experiences: [
    {
      id: 'exp-1',
      company: 'Acme',
      role: 'Dev',
      period: '2020',
      included: true,
      reason: '',
      bullets: [
        { id: 'b-1', ...text('Primeiro.') },
        { id: 'b-2', ...text('Segundo.') }
      ]
    }
  ],
  projects: [],
  skillCategories: [
    {
      id: 'sk-1',
      name: 'Backend',
      originalSkills: ['Node.js', 'Go'],
      proposedSkills: ['Node.js', 'Go'],
      finalSkills: ['Node.js', 'Go'],
      included: true,
      reason: ''
    }
  ],
  selectedEducationIds: ['edu-1'],
  selectedCertificationIds: [],
  selectedLanguageIds: [],
  refinementHistory: []
};

describe('plan diff', () => {
  it('lists text, inclusion, order, skills and selection changes', () => {
    const next: TailoringPlan = {
      ...plan,
      summary: {
        ...plan.summary,
        proposed: 'Resumo novo.',
        finalText: 'Resumo novo.',
        reason: 'Mais curto'
      },
      experiences: [
        {
          ...plan.experiences[0]!,
          bullets: [plan.experiences[0]!.bullets[1]!, plan.experiences[0]!.bullets[0]!]
        }
      ],
      skillCategories: [{ ...plan.skillCategories[0]!, finalSkills: ['Go'] }],
      selectedEducationIds: []
    };
    expect(diffPlans(plan, next)).toEqual([
      expect.objectContaining({ itemId: 'summary', after: 'Resumo novo.', reason: 'Mais curto' }),
      expect.objectContaining({ itemId: 'exp-1', scope: 'order' }),
      expect.objectContaining({ itemId: 'sk-1', before: 'Node.js, Go', after: 'Go' }),
      expect.objectContaining({ itemId: 'educations', scope: 'selection' })
    ]);
    expect(diffPlans(plan, plan)).toEqual([]);
  });

  it('reports a hidden bullet once, not as a reorder', () => {
    const hidden: TailoringPlan = {
      ...plan,
      experiences: [
        {
          ...plan.experiences[0]!,
          bullets: [
            plan.experiences[0]!.bullets[0]!,
            { ...plan.experiences[0]!.bullets[1]!, included: false }
          ]
        }
      ]
    };
    expect(diffPlans(plan, hidden)).toEqual([
      expect.objectContaining({ itemId: 'b-2', before: 'Segundo.', after: '(oculto)' })
    ]);
  });

  it('applies a manual text edit as an edited decision, or returns null for unknown items', () => {
    const edited = applyManualPlanEdit(plan, 'b-2', 'Meu texto.');
    expect(edited?.experiences[0]?.bullets[1]).toMatchObject({
      decision: 'edited',
      finalText: 'Meu texto.'
    });
    expect(applyManualPlanEdit(plan, 'headline', 'Engenheiro')?.headline?.finalText).toBe(
      'Engenheiro'
    );
    expect(applyManualPlanEdit(plan, 'missing', 'x')).toBeNull();
  });
});
