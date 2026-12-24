import type { FullProfile, ProfileImportDraft } from '@vitfolio/shared';

export const SOURCE_TEXT = `Bruno Lima Castro\nbruno@exemplo.com\nAcme Tech, Engenheiro de Software, 2021\n${'Reduziu o tempo de resposta. '.repeat(3)}`;

export function buildDraft(overrides: Partial<ProfileImportDraft> = {}): ProfileImportDraft {
  return {
    basics: {
      fullName: 'Bruno Lima Castro',
      headline: 'Engenheiro de Software',
      email: 'bruno@exemplo.com',
      phone: '',
      location: '',
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      summary: '',
      unverified: []
    },
    experiences: [
      {
        company: 'Acme Tech',
        role: 'Engenheiro de Software',
        location: '',
        startDate: '2021',
        endDate: '',
        isCurrent: true,
        bullets: [
          { content: 'Reduziu o tempo de resposta em 40%.', unverified: [], elsewhere: [] },
          { content: 'Aumentou as vendas em 87%.', unverified: ['87%'], elsewhere: [] }
        ],
        unverified: []
      }
    ],
    projects: [],
    skillCategories: [{ name: 'Backend', skills: ['Node.js', 'Python'] }],
    educations: [],
    certifications: [],
    languages: [{ name: 'Inglês', proficiency: 'Avançado', unverified: [] }],
    unusedLinks: [],
    leftOut: [],
    ...overrides
  };
}

export function buildProfile(overrides: Partial<FullProfile> = {}): FullProfile {
  return {
    basics: {
      id: 'profile-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      fullName: '',
      headline: '',
      email: '',
      phone: '',
      location: '',
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      summary: ''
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

/** A profile that already has the job, one of the skills and the language of the draft. */
export function buildFilledProfile(): FullProfile {
  const empty = buildProfile();
  const owned = { profileId: 'profile-1', sortOrder: 0 };
  return {
    ...empty,
    basics: { ...empty.basics, fullName: 'Bruno Castro', email: 'bruno@exemplo.com' },
    experiences: [
      {
        ...owned,
        id: 'exp-1',
        company: 'ACME TECH',
        role: 'Engenheiro de software',
        location: '',
        startDate: '03/2021',
        endDate: '',
        isCurrent: true,
        bullets: [
          {
            id: 'bullet-1',
            experienceId: 'exp-1',
            content: 'Reduziu o tempo de resposta em 40%',
            sortOrder: 0
          }
        ]
      }
    ],
    skillCategories: [{ ...owned, id: 'skills-1', name: 'Servidor', skills: ['NodeJS'] }],
    languages: [{ ...owned, id: 'language-1', name: 'inglês', proficiency: 'Fluente' }]
  };
}
