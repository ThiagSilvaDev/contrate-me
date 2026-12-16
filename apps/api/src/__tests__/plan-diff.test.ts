import { describe, expect, it } from 'vitest';
import {
  applyManualPlanEdit,
  diffPlans,
  revertPlanChanges,
  type FullProfile,
  type TailoringPlan
} from '@contrate-me/shared';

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

const profile = {
  educations: [{ id: 'edu-1', degree: 'Bacharelado', fieldOfStudy: 'Computação' }],
  certifications: [
    { id: 'cert-1', name: 'AWS' },
    { id: 'cert-2', name: 'Scrum' }
  ],
  languages: []
} as unknown as FullProfile;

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
    expect(diffPlans(plan, next, profile)).toEqual([
      expect.objectContaining({ itemId: 'summary', after: 'Resumo novo.', reason: 'Mais curto' }),
      expect.objectContaining({ itemId: 'exp-1', scope: 'order' }),
      expect.objectContaining({ itemId: 'sk-1', after: 'Go', removed: ['Node.js'], added: [] }),
      expect.objectContaining({ itemId: 'educations', removed: ['Bacharelado – Computação'] })
    ]);
    expect(diffPlans(plan, plan, profile)).toEqual([]);
  });

  it('names the selected items that entered and left', () => {
    const before = { ...plan, selectedCertificationIds: ['cert-1', 'gone'] };
    const after = { ...plan, selectedCertificationIds: ['cert-2'] };
    expect(diffPlans(before, after, profile)).toEqual([
      expect.objectContaining({
        itemId: 'certifications',
        removed: ['AWS', 'Item fora do perfil'],
        added: ['Scrum']
      })
    ]);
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
    expect(diffPlans(plan, hidden, profile)).toEqual([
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

describe('undoing single changes', () => {
  const after: TailoringPlan = {
    ...plan,
    summary: text('Resumo novo.'),
    experiences: [
      {
        ...plan.experiences[0]!,
        bullets: [
          { id: 'b-2', ...text('Segundo.') },
          { id: 'b-1', ...text('Primeiro, melhor.') }
        ]
      }
    ],
    skillCategories: [{ ...plan.skillCategories[0]!, finalSkills: ['Go'] }],
    selectedCertificationIds: ['cert-1']
  };
  const changes = diffPlans(plan, after, profile);
  const pick = (scope: string) => changes.filter((change) => change.scope === scope);

  it('puts everything back when nothing changed since', () => {
    const result = revertPlanChanges(after, plan, after, changes);
    expect(result.kept).toEqual([]);
    expect(diffPlans(plan, result.plan, profile)).toEqual([]);
  });

  it('undoes one change and leaves the others', () => {
    const { plan: next } = revertPlanChanges(after, plan, after, pick('bullet'));
    expect(diffPlans(after, next, profile).map(({ itemId }) => itemId)).toEqual(['b-1']);
    expect(next.summary.finalText).toBe('Resumo novo.');
  });

  it('keeps an item edited afterwards and the later edits around it', () => {
    const later: TailoringPlan = {
      ...after,
      summary: text('Editado depois.'),
      headline: { ...text('Título novo'), included: true },
      selectedCertificationIds: ['cert-1', 'cert-2']
    };
    const result = revertPlanChanges(later, plan, after, changes);
    expect(result.kept.map(({ itemId }) => itemId)).toEqual(['summary']);
    expect(result.plan.summary.finalText).toBe('Editado depois.');
    expect(result.plan.headline?.finalText).toBe('Título novo');
    expect(result.plan.selectedCertificationIds).toEqual(['cert-2']);
  });

  it('brings back only what the change removed, not items added to the profile since', () => {
    const before = { ...plan, selectedCertificationIds: ['cert-1'] };
    const drafted = { ...plan, selectedCertificationIds: [] };
    const removal = diffPlans(before, drafted, profile);
    const base = { ...before, selectedCertificationIds: ['cert-1', 'cert-2'] };
    expect(
      revertPlanChanges(drafted, base, drafted, removal).plan.selectedCertificationIds
    ).toEqual(['cert-1']);
  });

  it('undoing twice changes nothing', () => {
    const once = revertPlanChanges(after, plan, after, pick('summary'));
    expect(revertPlanChanges(once.plan, plan, after, pick('summary')).reverted).toEqual([]);
  });
});

describe('sources of a rewrite', () => {
  const full = {
    ...profile,
    experiences: [
      { id: 'exp-1', role: 'Dev', company: 'Acme', bullets: [{ id: 'b-1', content: 'Fato.' }] }
    ]
  } as unknown as FullProfile;
  const rewritten: TailoringPlan = {
    ...plan,
    summary: {
      ...text('Resumo original.'),
      proposed: 'Novo.',
      finalText: 'Novo.',
      evidenceIds: ['b-1', 'question-1', 'sumiu']
    }
  };

  it('names the profile items and answers a rewrite cites', () => {
    const questions = [{ id: 'question-1', question: 'Usou Go?', why: '', answer: 'Sim, 2 anos.' }];
    expect(diffPlans(plan, rewritten, full, questions)[0]?.sources).toEqual([
      { label: 'Dev · Acme', text: 'Fato.' },
      { label: 'Sua resposta: Usou Go?', text: 'Sim, 2 anos.' }
    ]);
  });

  it('has none for manual text', () => {
    const manual = applyManualPlanEdit(rewritten, 'summary', 'Eu escrevi.')!;
    expect(diffPlans(plan, manual, full)[0]).not.toHaveProperty('sources');
  });
});
