import { describe, expect, it } from 'vitest';
import type { FullProfile } from '@vitfolio/shared';
import { countSkills, evaluateProfileReadiness, filledBasics } from '../../lib/readiness.js';

function createBaseProfile(overrides: Partial<FullProfile> = {}): FullProfile {
  return {
    basics: {
      id: 'default-profile',
      fullName: '',
      headline: '',
      email: '',
      phone: '',
      location: '',
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      summary: '',
      updatedAt: '2026-01-01T00:00:00.000Z'
    },
    experiences: [],
    educations: [],
    projects: [],
    skillCategories: [],
    certifications: [],
    languages: [],
    ...overrides
  };
}

describe('evaluateProfileReadiness', () => {
  it('returns empty readiness state when profile is null', () => {
    expect(evaluateProfileReadiness(null)).toEqual({
      hasBasicIdentity: false,
      hasExperiencesOrProjects: false,
      hasSkills: false,
      hasEducation: false,
      completedCount: 0,
      totalCount: 4,
      percent: 0,
      isReadyForApplications: false,
      missingLabels: ['Dados pessoais', 'Experiências ou Projetos', 'Habilidades', 'Formação']
    });
  });

  it('treats whitespace-only names and empty skill categories as incomplete', () => {
    const profile = createBaseProfile({
      basics: {
        ...createBaseProfile().basics,
        fullName: '   '
      },
      skillCategories: [
        { id: 's1', profileId: 'default-profile', name: 'Backend', skills: [], sortOrder: 0 }
      ]
    });

    const readiness = evaluateProfileReadiness(profile);
    expect(readiness.hasBasicIdentity).toBe(false);
    expect(readiness.hasSkills).toBe(false);
    expect(readiness.completedCount).toBe(0);
    expect(readiness.percent).toBe(0);
    expect(readiness.isReadyForApplications).toBe(false);
    expect(readiness.missingLabels).toEqual([
      'Nome completo',
      'Experiências ou Projetos',
      'Habilidades',
      'Formação'
    ]);
  });

  it('marks profile ready for applications with name and at least one experience or project', () => {
    const withProject = createBaseProfile({
      basics: {
        ...createBaseProfile().basics,
        fullName: 'Marina Silva'
      },
      projects: [
        {
          id: 'p1',
          profileId: 'default-profile',
          name: 'Vitfolio',
          roleOrContext: 'Autora',
          url: '',
          repoUrl: '',
          techStack: ['TypeScript'],
          startDate: '2025',
          endDate: '',
          isCurrent: true,
          sortOrder: 0,
          bullets: []
        }
      ]
    });

    const readiness = evaluateProfileReadiness(withProject);
    expect(readiness.hasBasicIdentity).toBe(true);
    expect(readiness.hasExperiencesOrProjects).toBe(true);
    expect(readiness.hasSkills).toBe(false);
    expect(readiness.hasEducation).toBe(false);
    expect(readiness.completedCount).toBe(2);
    expect(readiness.percent).toBe(50);
    expect(readiness.isReadyForApplications).toBe(true);
    expect(readiness.missingLabels).toEqual(['Habilidades', 'Formação']);
  });

  it('reaches 100% readiness when all four core sections are filled', () => {
    const completeProfile = createBaseProfile({
      basics: {
        ...createBaseProfile().basics,
        fullName: 'Marina Silva'
      },
      experiences: [
        {
          id: 'e1',
          profileId: 'default-profile',
          company: 'Acme',
          role: 'Engenheira de Software',
          location: 'São Paulo',
          startDate: '2022',
          endDate: '',
          isCurrent: true,
          sortOrder: 0,
          bullets: []
        }
      ],
      skillCategories: [
        {
          id: 's1',
          profileId: 'default-profile',
          name: 'Backend',
          skills: ['TypeScript', 'Node.js'],
          sortOrder: 0
        }
      ],
      educations: [
        {
          id: 'ed1',
          profileId: 'default-profile',
          institution: 'USP',
          degree: 'Ciência da Computação',
          fieldOfStudy: '',
          startDate: '2018',
          endDate: '2022',
          sortOrder: 0
        }
      ]
    });

    const readiness = evaluateProfileReadiness(completeProfile);
    expect(readiness).toEqual({
      hasBasicIdentity: true,
      hasExperiencesOrProjects: true,
      hasSkills: true,
      hasEducation: true,
      completedCount: 4,
      totalCount: 4,
      percent: 100,
      isReadyForApplications: true,
      missingLabels: []
    });
  });
});

describe('what the profile already has', () => {
  it('names each kind of basic data once, ignoring blanks', () => {
    const profile = createBaseProfile();
    expect(filledBasics(profile)).toEqual([]);
    Object.assign(profile.basics, { fullName: '  ', phone: '(11) 90000-0000', location: 'Santos' });
    expect(filledBasics(profile)).toEqual(['Seus contatos']);
    Object.assign(profile.basics, { fullName: 'Ana', headline: 'Analista', summary: 'Resumo.' });
    expect(filledBasics(profile)).toEqual(['Seu nome', 'Seu cargo', 'Seus contatos', 'Seu resumo']);
  });

  it('counts the skills of every group', () => {
    const group = { profileId: 'p', name: 'Grupo', sortOrder: 0 };
    const skillCategories = [
      { ...group, id: 'a', skills: ['Excel', 'Canva'] },
      { ...group, id: 'b', skills: ['SEO'] },
      { ...group, id: 'c', skills: [] }
    ];
    expect(countSkills(createBaseProfile({ skillCategories }))).toBe(3);
  });
});
