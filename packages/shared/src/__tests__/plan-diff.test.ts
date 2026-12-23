import { describe, expect, it } from 'vitest';
import {
  applyManualPlanEdit,
  diffPlans,
  revertPlanChanges,
  type FullProfile,
  type TailoringPlan
} from '../index.js';
import { buildPlan, planText as text } from './fixtures.js';

const plan = buildPlan({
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
  selectedEducationIds: ['edu-1']
});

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

  it('has nothing to list for a first plan', () => {
    expect(diffPlans(null, plan, profile)).toEqual([]);
  });

  it('says when a whole record was hidden or shown, and why', () => {
    const hidden: TailoringPlan = {
      ...plan,
      experiences: [{ ...plan.experiences[0]!, included: false, reason: 'Pouco relevante' }]
    };
    expect(diffPlans(plan, hidden, profile)).toEqual([
      {
        itemId: 'exp-1',
        scope: 'record',
        label: 'Dev · Acme',
        before: 'Incluída',
        after: 'Oculta',
        reason: 'Pouco relevante'
      }
    ]);
    expect(diffPlans(hidden, plan, profile)).toEqual([
      expect.objectContaining({ before: 'Oculta', after: 'Incluída' })
    ]);
  });

  it('shows a hidden skill category as hidden, not as skills removed one by one', () => {
    const hidden = {
      ...plan,
      skillCategories: [{ ...plan.skillCategories[0]!, included: false }]
    };
    const [change] = diffPlans(plan, hidden, profile);
    expect(change).toMatchObject({ scope: 'skills', before: 'Node.js, Go', after: '(oculto)' });
    expect(change).not.toHaveProperty('removed');
  });

  it('names the languages and the order of the sections', () => {
    const spoken = {
      ...profile,
      languages: [{ id: 'lang-1', name: 'Inglês' }]
    } as unknown as FullProfile;
    const next: TailoringPlan = {
      ...plan,
      selectedLanguageIds: ['lang-1'],
      sectionOrder: ['skills', 'summary']
    };
    expect(diffPlans(plan, next, spoken)).toEqual([
      expect.objectContaining({
        label: 'Idiomas',
        before: '(oculto)',
        after: 'Inglês',
        added: ['Inglês']
      }),
      expect.objectContaining({
        itemId: 'sectionOrder',
        after: 'Habilidades Técnicas → Resumo Profissional'
      })
    ]);
  });

  it('uses the name an item has in this résumé, not in the profile', () => {
    const next: TailoringPlan = {
      ...plan,
      selectedEducationIds: [],
      resumeEdits: { educations: { 'edu-1': { fieldOfStudy: 'Engenharia' } } }
    };
    expect(diffPlans(plan, next, profile)[0]?.removed).toEqual(['Bacharelado – Engenharia']);
  });

  it('ignores records and skill categories added to the plan since', () => {
    const next: TailoringPlan = {
      ...plan,
      experiences: [...plan.experiences, { ...plan.experiences[0]!, id: 'exp-2' }],
      skillCategories: [...plan.skillCategories, { ...plan.skillCategories[0]!, id: 'sk-2' }]
    };
    expect(diffPlans(plan, next, profile)).toEqual([]);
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

  it('names a source in any part of the profile', () => {
    const everything = {
      basics: { id: 'p', headline: 'Dev', summary: 'Resumo.' },
      experiences: [],
      projects: [{ id: 'proj-1', name: 'App', bullets: [{ id: 'pb-1', content: 'Criou.' }] }],
      skillCategories: [{ id: 'sk-1', name: 'Backend', skills: ['Go', 'Rust'] }],
      certifications: [{ id: 'cert-1', name: 'AWS', issuer: 'Amazon' }],
      educations: [{ id: 'edu-1', degree: 'Bacharelado', institution: 'USP' }],
      languages: []
    } as unknown as FullProfile;
    const cited = {
      ...rewritten,
      summary: {
        ...rewritten.summary,
        evidenceIds: ['p', 'proj-1', 'pb-1', 'sk-1', 'cert-1', 'edu-1', 'pb-1']
      }
    };
    expect(diffPlans(plan, cited, everything)[0]?.sources).toEqual([
      { label: 'Perfil mestre', text: 'Dev · Resumo.' },
      { label: 'App', text: 'App' },
      { label: 'App', text: 'Criou.' },
      { label: 'Habilidades: Backend', text: 'Go, Rust' },
      { label: 'Certificações', text: 'AWS · Amazon' },
      { label: 'Formação', text: 'Bacharelado · USP' }
    ]);
  });

  it('has none for a passage that was hidden, shown again or put back as it was', () => {
    const hidden = { ...rewritten, summary: { ...rewritten.summary, included: false } };
    const original = {
      ...rewritten,
      summary: { ...rewritten.summary, decision: 'original' as const }
    };
    for (const [from, to] of [
      [rewritten, hidden],
      [hidden, rewritten],
      [rewritten, original]
    ] as const) {
      const [change] = diffPlans(from, to, full);
      expect(change).toMatchObject({ itemId: 'summary' });
      expect(change).not.toHaveProperty('sources');
    }
  });

  it('has none for manual text', () => {
    const manual = applyManualPlanEdit(rewritten, 'summary', 'Eu escrevi.')!;
    expect(diffPlans(plan, manual, full)[0]).not.toHaveProperty('sources');
  });
});
