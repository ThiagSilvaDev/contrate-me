import { describe, expect, it } from 'vitest';
import {
  applyResumeEdits,
  changedItemIds,
  EDUCATION_DEGREE_GROUPS,
  EDUCATION_DEGREE_OPTIONS,
  findEducationDegreeOption,
  fitFromPlan,
  fitMatchScore,
  openingWord,
  planFitFields,
  requirementQuestion,
  TailoringPlanSchema,
  type FitAssessment,
  type FullProfile,
  type PlanChange
} from '../index.js';

const profile: FullProfile = {
  basics: {
    id: 'p-1',
    updatedAt: '2025-01-01T00:00:00.000Z',
    fullName: 'Ana Souza',
    headline: 'Desenvolvedora',
    email: 'ana@example.com',
    phone: '',
    location: 'São Paulo',
    linkedinUrl: '',
    githubUrl: '',
    portfolioUrl: '',
    summary: 'Resumo.'
  },
  experiences: [
    {
      id: 'exp-1',
      profileId: 'p-1',
      company: 'ACME',
      role: 'Dev',
      location: '',
      startDate: '2020',
      endDate: '',
      isCurrent: true,
      sortOrder: 0,
      bullets: [{ id: 'b-1', experienceId: 'exp-1', content: 'Fiz X.', sortOrder: 0 }]
    },
    {
      id: 'exp-2',
      profileId: 'p-1',
      company: 'Beta',
      role: 'Estagiária',
      location: '',
      startDate: '2018',
      endDate: '2019',
      isCurrent: false,
      sortOrder: 1,
      bullets: []
    }
  ],
  educations: [],
  projects: [],
  skillCategories: [],
  certifications: [],
  languages: [
    { id: 'l-1', profileId: 'p-1', name: 'Inglês', proficiency: 'Avançado', sortOrder: 0 }
  ]
};

const fit: FitAssessment = {
  matchScore: 64,
  strategySummary: 'Destacar backend.',
  assessedAt: '2025-01-01T00:00:00.000Z',
  requirements: [
    {
      id: 'r-1',
      text: 'TypeScript',
      priority: 'required',
      status: 'supported',
      evidenceIds: ['b-1'],
      focus: 'highlight',
      note: 'ok'
    },
    {
      id: 'r-2',
      text: 'Kafka',
      priority: 'preferred',
      status: 'partial',
      evidenceIds: [],
      focus: 'normal',
      note: ''
    },
    {
      id: 'r-3',
      text: 'Go',
      priority: 'required',
      status: 'missing',
      evidenceIds: [],
      focus: 'ignore',
      note: ''
    }
  ]
};

describe('fit helpers', () => {
  it('has a score only when the diagnosis assessed requirements', () => {
    expect(fitMatchScore(fit)).toBe(64);
    expect(fitMatchScore({ matchScore: 90, requirements: [] })).toBeNull();
    expect(fitMatchScore(null)).toBeNull();
  });

  it('copies a diagnosis into the plan as strengths, gaps and assessments', () => {
    expect(planFitFields(fit)).toEqual({
      matchScore: 64,
      strategySummary: 'Destacar backend.',
      requirementAssessments: [
        { text: 'TypeScript', priority: 'required', status: 'supported', evidenceIds: ['b-1'] },
        { text: 'Kafka', priority: 'preferred', status: 'partial', evidenceIds: [] },
        { text: 'Go', priority: 'required', status: 'missing', evidenceIds: [] }
      ],
      strengths: ['TypeScript'],
      gaps: ['Evidência parcial de Kafka', 'Sem evidência no perfil de Go']
    });
  });

  it('rebuilds a diagnosis from a plan stored before the diagnosis step', () => {
    const plan = TailoringPlanSchema.parse({ summary: {}, ...planFitFields(fit) });

    expect(fitFromPlan(plan)).toEqual({
      matchScore: 64,
      strategySummary: 'Destacar backend.',
      reasoningContent: undefined,
      assessedAt: '',
      requirements: [
        {
          text: 'TypeScript',
          priority: 'required',
          status: 'supported',
          evidenceIds: ['b-1'],
          id: 'requirement-1',
          focus: 'normal',
          note: ''
        },
        {
          text: 'Kafka',
          priority: 'preferred',
          status: 'partial',
          evidenceIds: [],
          id: 'requirement-2',
          focus: 'normal',
          note: ''
        },
        {
          text: 'Go',
          priority: 'required',
          status: 'missing',
          evidenceIds: [],
          id: 'requirement-3',
          focus: 'normal',
          note: ''
        }
      ]
    });
  });

  it('has no diagnosis for a plan without assessments, or no plan', () => {
    expect(fitFromPlan(TailoringPlanSchema.parse({ matchScore: 50, summary: {} }))).toBeNull();
    expect(fitFromPlan(null)).toBeNull();
    expect(fitFromPlan(undefined)).toBeNull();
  });

  it('asks about a requirement with its trimmed text', () => {
    expect(requirementQuestion('  Docker ')).toBe('Qual é a sua experiência com “Docker”?');
  });
});

describe('applyResumeEdits', () => {
  it('returns the profile untouched without edits', () => {
    expect(applyResumeEdits(profile)).toBe(profile);
  });

  it('overrides only the edited basics and records, by id', () => {
    const edited = applyResumeEdits(profile, {
      basics: { location: 'Remoto' },
      experiences: { 'exp-2': { role: 'Estagiária de Dados' }, 'exp-404': { role: 'Fantasma' } },
      languages: { 'l-1': { proficiency: 'Fluente' } }
    });

    expect(edited.basics).toEqual({ ...profile.basics, location: 'Remoto' });
    expect(edited.experiences.map(({ role }) => role)).toEqual(['Dev', 'Estagiária de Dados']);
    expect(edited.experiences[0]).toEqual(profile.experiences[0]);
    expect(edited.languages[0]?.proficiency).toBe('Fluente');
    // The source profile is not mutated.
    expect(profile.basics.location).toBe('São Paulo');
    expect(profile.experiences[1]?.role).toBe('Estagiária');
  });
});

describe('education degrees', () => {
  it('lists every group option once and finds options by value', () => {
    expect(EDUCATION_DEGREE_OPTIONS).toHaveLength(
      EDUCATION_DEGREE_GROUPS.reduce((total, { options }) => total + options.length, 0)
    );
    expect(new Set(EDUCATION_DEGREE_OPTIONS.map(({ value }) => value)).size).toBe(
      EDUCATION_DEGREE_OPTIONS.length
    );
    expect(findEducationDegreeOption('Tecnólogo')?.label).toBe(
      'Tecnólogo (Curso Superior de Tecnologia)'
    );
    expect(findEducationDegreeOption('tecnólogo')).toBeUndefined();
    expect(findEducationDegreeOption('MBA')).toBeUndefined();
  });
});

describe('small text and change helpers', () => {
  it('reads the opening word without case, accents or punctuation', () => {
    expect(openingWord('  "Responsável" por APIs')).toBe('responsavel');
    expect(openingWord('Liderei a migração')).toBe('liderei');
    expect(openingWord('')).toBe('');
  });

  it('collects the distinct item ids a set of changes touched', () => {
    const change = (itemId: string): PlanChange => ({
      itemId,
      scope: 'bullet',
      label: itemId,
      before: 'a',
      after: 'b',
      reason: ''
    });
    expect(changedItemIds([change('b-1'), change('summary'), change('b-1')])).toEqual(
      new Set(['b-1', 'summary'])
    );
  });
});
