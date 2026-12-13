import { describe, expect, it } from 'vitest';
import {
  NO_REFINEMENT_CHANGES_NOTE,
  type FitRequirement,
  type FullProfile,
  type TailoringPlan
} from '@contrate-me/shared';
import {
  buildEvidenceIndex,
  countFit,
  highlightedRequirementIds,
  requirementInstruction,
  resolveEvidence,
  resolveFit,
  sortRequirements,
  targetedRequirementIds
} from '../features/applications/fit/fit-evidence.js';
import { diffPlans, visiblePlanIds } from '../features/applications/review/plan-changes.js';
import { createEmptyTailoringPlan } from '../features/applications/review/review-metrics.js';

const profile: FullProfile = {
  basics: {
    id: 'profile-1',
    fullName: 'Ana',
    headline: 'Backend',
    email: '',
    phone: '',
    location: '',
    linkedinUrl: '',
    githubUrl: '',
    portfolioUrl: '',
    summary: 'Desenvolvedora Node.js.',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  experiences: [
    {
      id: 'exp-1',
      profileId: 'profile-1',
      company: 'Fintech',
      role: 'Backend Dev',
      location: '',
      startDate: '2022',
      endDate: '',
      isCurrent: true,
      sortOrder: 0,
      bullets: [{ id: 'b-1', experienceId: 'exp-1', content: 'Criou APIs Node.js.', sortOrder: 0 }]
    }
  ],
  projects: [],
  educations: [],
  skillCategories: [
    { id: 'sk-1', profileId: 'profile-1', name: 'Backend', skills: ['Node.js'], sortOrder: 0 }
  ],
  certifications: [],
  languages: []
};

const requirement = (
  id: string,
  status: FitRequirement['status'],
  priority: FitRequirement['priority'],
  evidenceIds: string[] = []
): FitRequirement => ({
  id,
  text: id,
  status,
  priority,
  evidenceIds,
  focus: 'normal',
  note: ''
});

function planWithExperience(): TailoringPlan {
  return {
    ...createEmptyTailoringPlan(),
    summary: {
      included: true,
      original: 'Resumo',
      proposed: 'Resumo',
      reason: '',
      decision: 'approved',
      finalText: 'Resumo'
    },
    experiences: [
      {
        id: 'exp-1',
        company: 'Fintech',
        role: 'Backend Dev',
        period: '',
        included: true,
        reason: '',
        bullets: [
          {
            id: 'b-1',
            original: 'Criou APIs.',
            proposed: 'Criou APIs.',
            reason: '',
            included: true,
            decision: 'approved',
            finalText: 'Criou APIs.'
          }
        ]
      }
    ]
  };
}

describe('fit evidence', () => {
  it('resolves cited records to labels and review targets, dropping deleted records', () => {
    const index = buildEvidenceIndex(profile);
    expect(resolveEvidence({ evidenceIds: ['b-1', 'deleted', 'sk-1'] }, index)).toEqual([
      {
        id: 'b-1',
        label: 'Backend Dev · Fintech',
        detail: 'Criou APIs Node.js.',
        targetId: 'review-item-b-1'
      },
      {
        id: 'sk-1',
        label: 'Habilidades · Backend',
        detail: 'Node.js',
        targetId: 'review-skills'
      }
    ]);
  });

  it('keeps computed timeline evidence visible next to the summary', () => {
    const index = buildEvidenceIndex(profile);
    expect(resolveEvidence({ evidenceIds: ['timeline-total'] }, index)).toEqual([
      {
        id: 'timeline-total',
        label: 'Tempo de experiência',
        detail: 'Calculado a partir das datas das experiências do perfil.',
        targetId: 'review-summary'
      }
    ]);
  });

  it('puts required gaps first and counts proven required items', () => {
    const items = [
      requirement('ok', 'supported', 'required'),
      requirement('nice-gap', 'missing', 'preferred'),
      requirement('partial', 'partial', 'required'),
      requirement('gap', 'missing', 'required')
    ];
    expect(sortRequirements(items).map(({ id }) => id)).toEqual([
      'gap',
      'nice-gap',
      'partial',
      'ok'
    ]);
    expect(countFit(items)).toEqual({
      required: 3,
      requiredProven: 1,
      supported: 1,
      partial: 1,
      missing: 2
    });
  });

  it('falls back to the diagnosis stored in legacy plans', () => {
    const plan = createEmptyTailoringPlan();
    plan.matchScore = 40;
    plan.requirementAssessments = [
      { text: 'Docker', priority: 'required', status: 'missing', evidenceIds: [] }
    ];
    expect(resolveFit({ fitAssessment: undefined, tailoringPlan: plan })).toMatchObject({
      matchScore: 40,
      requirements: [{ id: 'requirement-1', text: 'Docker', focus: 'normal' }]
    });
    expect(resolveFit({ fitAssessment: null, tailoringPlan: null })).toBeNull();
  });

  it('writes assistant instructions that never ask for unsupported facts', () => {
    const index = buildEvidenceIndex(profile);
    expect(
      requirementInstruction(requirement('Node.js', 'partial', 'required'), [index.get('b-1')!])
    ).toBe(
      'Dê mais destaque ao requisito "Node.js" usando as evidências de Backend Dev · Fintech, sem acrescentar fatos que não estejam no perfil.'
    );
    expect(requirementInstruction(requirement('Go', 'missing', 'required'), [])).toMatch(
      /Se não houver evidência, mantenha o texto atual\.$/
    );
  });
});

describe('plan changes', () => {
  it('lists the items an AI refinement changed, with their review targets', () => {
    const before = planWithExperience();
    const after = planWithExperience();
    after.summary.finalText = 'Resumo novo';
    after.experiences[0].bullets[0].finalText = 'Construiu APIs.';
    after.selectedLanguageIds = ['lang-1'];
    expect(diffPlans(before, after)).toEqual([
      { itemId: 'summary', targetId: 'review-summary', label: 'Resumo reescrito' },
      {
        itemId: 'b-1',
        targetId: 'review-item-b-1',
        label: 'Bullet reescrito em Backend Dev · Fintech'
      },
      {
        itemId: 'selectedLanguageIds',
        targetId: 'review-languages',
        label: 'Seleção de idiomas alterada'
      }
    ]);
    expect(diffPlans(before, planWithExperience())).toEqual([]);
  });

  it('lists a rewritten headline first', () => {
    const headline = {
      included: true as const,
      original: 'Dev',
      proposed: 'Dev',
      reason: '',
      decision: 'approved' as const,
      finalText: 'Dev'
    };
    const before = { ...planWithExperience(), headline };
    const after = {
      ...planWithExperience(),
      headline: { ...headline, proposed: 'Dev Backend', finalText: 'Dev Backend' }
    };
    expect(diffPlans(before, after)).toEqual([
      { itemId: 'headline', targetId: 'review-headline', label: 'Título reescrito' }
    ]);
  });

  it('lists bullet reordering as a change of the record', () => {
    const before = planWithExperience();
    const second = { ...before.experiences[0].bullets[0], id: 'b-2' };
    before.experiences[0].bullets.push(second);
    const after = structuredClone(before);
    after.experiences[0].bullets.reverse();
    expect(diffPlans(before, after)).toEqual([
      {
        itemId: 'exp-1',
        targetId: 'review-item-exp-1',
        label: 'Bullets reordenados em Backend Dev · Fintech'
      }
    ]);
    after.experiences[0].bullets = after.experiences[0].bullets.filter(({ id }) => id !== 'b-1');
    expect(diffPlans(before, after).map(({ label }) => label)).toEqual([]);
  });

  it('treats evidence inside hidden records as hidden from the resume', () => {
    const plan = planWithExperience();
    expect(visiblePlanIds(plan).has('b-1')).toBe(true);
    plan.experiences[0].included = false;
    expect(visiblePlanIds(plan).has('b-1')).toBe(false);
  });
});

describe('requirement highlights', () => {
  const requirements = [
    { id: 'requirement-1', text: 'Boa comunicação' },
    { id: 'requirement-2', text: 'Docker' }
  ];

  it('targets the requirements a generated instruction quotes', () => {
    const instruction = requirementInstruction({ text: 'Boa comunicação', status: 'partial' }, []);
    expect(targetedRequirementIds(instruction, requirements)).toEqual(['requirement-1']);
    expect(targetedRequirementIds('Deixe os bullets concisos.', requirements)).toEqual([]);
  });

  it('collects requirements quoted by applied refinements', () => {
    const plan: Pick<TailoringPlan, 'refinementHistory'> = {
      refinementHistory: [
        { instruction: 'Destaque "Boa comunicação".', appliedAt: '', note: 'Resumo atualizado.' },
        { instruction: 'Destaque "Docker".', appliedAt: '', note: NO_REFINEMENT_CHANGES_NOTE }
      ]
    };
    expect([...highlightedRequirementIds(plan, requirements)]).toEqual(['requirement-1']);
  });
});
