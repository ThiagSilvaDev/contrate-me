import { describe, expect, it } from 'vitest';
import {
  buildResumeDataFromPlan,
  buildResumeDataFromProfile,
  estimateResumePages,
  type FullProfile,
  type TailoringPlan
} from '@contrate-me/shared';

function createFullProfile(): FullProfile {
  return {
    basics: {
      id: 'default-profile',
      fullName: 'Marina Silva',
      headline: 'Engenheira de Software Full-Stack',
      email: 'marina@example.com',
      phone: '+55 11 99999-0000',
      location: 'São Paulo, SP',
      linkedinUrl: 'https://linkedin.com/in/marina',
      githubUrl: 'https://github.com/marina',
      portfolioUrl: 'https://marina.dev',
      summary: 'Engenheira com 6 anos construindo sistemas web escaláveis.',
      updatedAt: '2026-01-01T00:00:00.000Z'
    },
    experiences: [
      {
        id: 'exp-1',
        profileId: 'default-profile',
        company: 'Fintech Alpha',
        role: 'Engenheira Backend Sênior',
        subtitle: 'Squad de Pagamentos',
        location: 'Remoto',
        startDate: '2022-03',
        endDate: '',
        isCurrent: true,
        sortOrder: 0,
        bullets: [
          {
            id: 'b-1',
            experienceId: 'exp-1',
            content: 'Construiu APIs de cobrança em Node.js.',
            sortOrder: 0
          },
          {
            id: 'b-2',
            experienceId: 'exp-1',
            content: 'Reduziu latência p95 de 420ms para 140ms.',
            sortOrder: 1
          }
        ]
      },
      {
        id: 'exp-2',
        profileId: 'default-profile',
        company: 'Agência Beta',
        role: 'Desenvolvedora Júnior',
        location: 'São Paulo, SP',
        startDate: '2019-01',
        endDate: '2022-02',
        isCurrent: false,
        sortOrder: 1,
        bullets: [
          {
            id: 'b-3',
            experienceId: 'exp-2',
            content: 'Desenvolveu portais institucionais.',
            sortOrder: 0
          }
        ]
      }
    ],
    projects: [
      {
        id: 'proj-1',
        profileId: 'default-profile',
        name: 'Contrate-me',
        roleOrContext: 'Projeto open source',
        url: 'https://contrate.me',
        repoUrl: 'https://github.com/marina/contrate-me',
        techStack: ['TypeScript', 'Svelte'],
        startDate: '2025-01',
        endDate: '',
        isCurrent: true,
        sortOrder: 0,
        bullets: [
          {
            id: 'pb-1',
            projectId: 'proj-1',
            content: 'Criou fluxo de revisão interativa de currículo.',
            sortOrder: 0
          }
        ]
      }
    ],
    educations: [
      {
        id: 'edu-1',
        profileId: 'default-profile',
        institution: 'USP',
        degree: 'Bacharelado',
        fieldOfStudy: 'Ciência da Computação',
        startDate: '2015',
        endDate: '2019',
        sortOrder: 0
      },
      {
        id: 'edu-2',
        profileId: 'default-profile',
        institution: 'FIAP',
        degree: 'MBA',
        fieldOfStudy: 'Arquitetura de Software',
        startDate: '2021',
        endDate: '2022',
        sortOrder: 1
      }
    ],
    skillCategories: [
      {
        id: 'sk-1',
        profileId: 'default-profile',
        name: 'Backend',
        skills: ['Node.js', 'TypeScript', 'PostgreSQL'],
        sortOrder: 0
      },
      {
        id: 'sk-empty',
        profileId: 'default-profile',
        name: 'Vazia',
        skills: [],
        sortOrder: 1
      }
    ],
    certifications: [
      {
        id: 'cert-1',
        profileId: 'default-profile',
        name: 'AWS Solutions Architect',
        issuer: 'AWS',
        issueDate: '2024',
        url: 'https://aws.amazon.com/cert/1',
        sortOrder: 0
      }
    ],
    languages: [
      {
        id: 'lang-1',
        profileId: 'default-profile',
        name: 'Português',
        proficiency: 'Nativo',
        sortOrder: 0
      },
      {
        id: 'lang-2',
        profileId: 'default-profile',
        name: 'Inglês',
        proficiency: 'Avançado',
        sortOrder: 1
      }
    ]
  };
}

function createPlan(): TailoringPlan {
  return {
    matchScore: 84,
    strengths: [],
    gaps: [],
    strategySummary: '',
    headline: {
      included: true,
      original: 'Engenheira de Software Full-Stack',
      proposed: 'Engenheira Backend Sênior | Node.js · PostgreSQL',
      reason: 'Alinha com a vaga',
      decision: 'approved',
      finalText: 'Engenheira Backend Sênior | Node.js · PostgreSQL'
    },
    summary: {
      included: true,
      original: 'Engenheira com 6 anos construindo sistemas web escaláveis.',
      proposed:
        'Engenheira backend com 6 anos construindo APIs de alta disponibilidade em Node.js.',
      reason: 'Destaca Node.js',
      decision: 'approved',
      finalText:
        'Engenheira backend com 6 anos construindo APIs de alta disponibilidade em Node.js.'
    },
    experiences: [
      {
        id: 'exp-1',
        company: 'Fintech Alpha',
        role: 'Engenheira Backend Sênior',
        period: '2022-03 – Atual',
        included: true,
        reason: '',
        bullets: [
          {
            id: 'b-1',
            original: 'Construiu APIs de cobrança em Node.js.',
            proposed: 'Projetou APIs de cobrança em Node.js e TypeScript.',
            reason: '',
            included: true,
            decision: 'edited',
            finalText: 'Arquitetou APIs de cobrança em Node.js com 99,9% de disponibilidade.'
          },
          {
            id: 'b-2',
            original: 'Reduziu latência p95 de 420ms para 140ms.',
            proposed: 'Otimizou latência p95 de 420ms para 140ms.',
            reason: '',
            included: true,
            decision: 'original',
            finalText: 'Otimizou latência p95 de 420ms para 140ms.'
          }
        ]
      },
      {
        id: 'exp-2',
        company: 'Agência Beta',
        role: 'Desenvolvedora Júnior',
        period: '2019-01 – 2022-02',
        included: false,
        reason: 'Menos relevante',
        bullets: [
          {
            id: 'b-3',
            original: 'Desenvolveu portais institucionais.',
            proposed: 'Desenvolveu portais institucionais.',
            reason: '',
            included: true,
            decision: 'approved',
            finalText: 'Desenvolveu portais institucionais.'
          }
        ]
      },
      {
        id: 'exp-deleted',
        company: 'Antiga',
        role: 'Dev',
        period: '2018',
        included: true,
        reason: '',
        bullets: []
      }
    ],
    projects: [
      {
        id: 'proj-1',
        name: 'Contrate-me',
        techStack: ['TypeScript', 'Svelte'],
        period: '2025-01 – Atual',
        included: true,
        reason: '',
        bullets: [
          {
            id: 'pb-1',
            original: 'Criou fluxo de revisão interativa de currículo.',
            proposed: 'Implementou revisão interativa de currículo em TypeScript.',
            reason: '',
            included: false,
            decision: 'approved',
            finalText: 'Implementou revisão interativa de currículo em TypeScript.'
          }
        ]
      }
    ],
    skillCategories: [
      {
        id: 'sk-1',
        name: 'Backend',
        originalSkills: ['Node.js', 'TypeScript', 'PostgreSQL'],
        proposedSkills: ['PostgreSQL', 'Node.js'],
        finalSkills: ['TypeScript', ' ', 'Node.js'],
        included: true,
        reason: ''
      },
      {
        id: 'sk-excluded',
        name: 'Oculta',
        originalSkills: ['Docker'],
        proposedSkills: ['Docker'],
        included: false,
        reason: ''
      }
    ],
    selectedEducationIds: ['edu-1'],
    selectedCertificationIds: [],
    selectedLanguageIds: ['lang-2'],
    resumeEdits: {
      basics: { location: 'Remoto · Brasil' },
      experiences: {
        'exp-1': { subtitle: 'Plataforma Financeira' }
      }
    },
    refinementHistory: []
  };
}

describe('buildResumeDataFromProfile', () => {
  it('maps the complete profile and drops empty skill categories', () => {
    const profile = createFullProfile();
    const result = buildResumeDataFromProfile(profile);

    expect(result.basics).toEqual({
      fullName: 'Marina Silva',
      headline: 'Engenheira de Software Full-Stack',
      email: 'marina@example.com',
      phone: '+55 11 99999-0000',
      location: 'São Paulo, SP',
      linkedinUrl: 'https://linkedin.com/in/marina',
      githubUrl: 'https://github.com/marina',
      portfolioUrl: 'https://marina.dev',
      summary: 'Engenheira com 6 anos construindo sistemas web escaláveis.'
    });
    expect(result.experiences).toHaveLength(2);
    expect(result.experiences[0].subtitle).toBe('Squad de Pagamentos');
    expect(result.experiences[0].bullets).toEqual([
      'Construiu APIs de cobrança em Node.js.',
      'Reduziu latência p95 de 420ms para 140ms.'
    ]);
    expect(result.projects).toHaveLength(1);
    expect(result.projects[0].bullets).toEqual(['Criou fluxo de revisão interativa de currículo.']);
    expect(result.skillCategories).toEqual([
      { id: 'sk-1', name: 'Backend', skills: ['Node.js', 'TypeScript', 'PostgreSQL'] }
    ]);
    expect(result.educations).toHaveLength(2);
    expect(result.certifications).toHaveLength(1);
    expect(result.languages).toHaveLength(2);
  });
});

describe('buildResumeDataFromPlan', () => {
  it('applies decisions, inclusion flags, resumeEdits, and ignores deleted records', () => {
    const profile = createFullProfile();
    const plan = createPlan();
    const result = buildResumeDataFromPlan(profile, plan);

    expect(result.basics.headline).toBe('Engenheira Backend Sênior | Node.js · PostgreSQL');
    expect(result.basics.summary).toBe(
      'Engenheira backend com 6 anos construindo APIs de alta disponibilidade em Node.js.'
    );
    expect(result.basics.location).toBe('Remoto · Brasil');

    expect(result.experiences).toHaveLength(1);
    expect(result.experiences[0].id).toBe('exp-1');
    expect(result.experiences[0].subtitle).toBe('Plataforma Financeira');
    expect(result.experiences[0].bullets).toEqual([
      'Arquitetou APIs de cobrança em Node.js com 99,9% de disponibilidade.',
      'Reduziu latência p95 de 420ms para 140ms.'
    ]);

    expect(result.projects).toHaveLength(1);
    expect(result.projects[0].bullets).toEqual([]);

    expect(result.skillCategories).toEqual([
      { id: 'sk-1', name: 'Backend', skills: ['TypeScript', 'Node.js'] }
    ]);
    expect(result.educations.map((e) => e.id)).toEqual(['edu-1']);
    expect(result.certifications).toEqual([]);
    expect(result.languages.map((l) => l.id)).toEqual(['lang-2']);
  });

  it('omits summary text when summary.included is false', () => {
    const profile = createFullProfile();
    const plan = createPlan();
    plan.summary.included = false;
    expect(buildResumeDataFromPlan(profile, plan).basics.summary).toBe('');
  });
});

describe('estimateResumePages', () => {
  it('returns 0 for an empty résumé', () => {
    const empty = buildResumeDataFromProfile({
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
        updatedAt: ''
      },
      experiences: [],
      projects: [],
      educations: [],
      skillCategories: [],
      certifications: [],
      languages: []
    });
    expect(estimateResumePages(empty)).toBe(0);
  });

  it('estimates 1 page for a concise résumé and more pages for long content', () => {
    const profile = createFullProfile();
    const concise = buildResumeDataFromProfile(profile);
    expect(estimateResumePages(concise, 'normal')).toBe(1);

    const longBullet =
      'Liderou migração de microsserviços de pagamentos distribuídos com alta disponibilidade, observabilidade e redução mensurável de latência em produção.';
    const expanded = {
      ...concise,
      experiences: Array.from({ length: 4 }, (_, index) => ({
        ...concise.experiences[0],
        id: `exp-long-${index}`,
        bullets: Array.from({ length: 5 }, () => longBullet)
      }))
    };

    const normalPages = estimateResumePages(expanded, 'normal');
    const compactPages = estimateResumePages(expanded, 'compact');
    expect(normalPages).toBeGreaterThanOrEqual(2);
    expect(compactPages).toBeLessThanOrEqual(normalPages);
  });
});
