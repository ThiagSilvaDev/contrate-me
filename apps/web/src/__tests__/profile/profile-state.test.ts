import { describe, expect, it } from 'vitest';
import type { FullProfile } from '@vitfolio/shared';
import { createItemEditor, editItem } from '../../features/profile/state/actions.js';
import {
  mergeSkillWithDraft,
  splitCsv,
  toExperienceDraft,
  toNewExperiencePayload,
  toNewProjectPayload,
  toSkillCategoryPayload,
  toUpdatedExperiencePayload,
  toUpdatedProjectPayload,
  toProjectDraft,
  validateCertification,
  validateEducation,
  validateExperienceDraft,
  validateLanguage,
  validateProjectDraft,
  validateSkillCategory
} from '../../features/profile/state/mappers.js';

function createSampleProfile(): FullProfile {
  return {
    basics: {
      id: 'default-profile',
      fullName: 'Marina Silva',
      headline: 'Engenheira Full-Stack',
      email: 'marina@example.com',
      phone: '+55 11 99999-0000',
      location: 'São Paulo, SP',
      linkedinUrl: 'https://linkedin.com/in/marina',
      githubUrl: 'https://github.com/marina',
      portfolioUrl: 'https://marina.dev',
      summary: 'Experiência em TypeScript e sistemas distribuídos.',
      updatedAt: '2026-01-01T00:00:00.000Z'
    },
    experiences: [
      {
        id: 'exp-1',
        profileId: 'default-profile',
        company: 'Acme',
        role: 'Senior Engineer',
        location: 'Remoto - Brasil',
        startDate: 'Jan 2023',
        endDate: 'Dez 2024',
        isCurrent: true,
        sortOrder: 0,
        bullets: [
          {
            id: 'eb-1',
            experienceId: 'exp-1',
            content: '  Reduziu latência em 35%.  ',
            sortOrder: 0
          },
          {
            id: '',
            experienceId: 'exp-1',
            content: '   ',
            sortOrder: 1
          },
          {
            id: '',
            experienceId: 'exp-1',
            content: 'Liderou migração para Fastify.',
            sortOrder: 2
          }
        ]
      }
    ],
    projects: [
      {
        id: 'proj-1',
        profileId: 'default-profile',
        name: 'Vitfolio',
        roleOrContext: 'Criadora e Mantenedora',
        url: 'https://vitfolio.example.com',
        repoUrl: 'https://github.com/marina/vitfolio',
        techStack: ['TypeScript', 'Svelte'],
        startDate: 'Jan 2025',
        endDate: '',
        isCurrent: true,
        sortOrder: 0,
        bullets: [
          {
            id: 'pb-1',
            projectId: 'proj-1',
            content: 'Implementou engine de ajuste em 1 página.',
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
        startDate: '2018',
        endDate: '2022',
        sortOrder: 0
      }
    ],
    skillCategories: [
      {
        id: 'cat-1',
        profileId: 'default-profile',
        name: 'Backend',
        skills: ['Node.js', 'TypeScript'],
        sortOrder: 0
      }
    ],
    certifications: [
      {
        id: 'cert-1',
        profileId: 'default-profile',
        name: 'AWS SAA',
        issuer: 'AWS',
        issueDate: '2024',
        url: '',
        sortOrder: 0
      }
    ],
    languages: [
      {
        id: 'lang-1',
        profileId: 'default-profile',
        name: 'Inglês',
        proficiency: 'Avançado C1',
        sortOrder: 0
      }
    ]
  };
}

describe('profile-mappers', () => {
  it('splits CSV strings and merges skill drafts without case-insensitive duplicates', () => {
    expect(splitCsv(' TypeScript, , Node.js , Fastify ')).toEqual([
      'TypeScript',
      'Node.js',
      'Fastify'
    ]);

    expect(mergeSkillWithDraft(['Node.js', 'TypeScript'], '  Docker  ')).toEqual([
      'Node.js',
      'TypeScript',
      'Docker'
    ]);
    expect(mergeSkillWithDraft(['Node.js', 'TypeScript'], 'node.js')).toEqual([
      'Node.js',
      'TypeScript'
    ]);
    expect(mergeSkillWithDraft(['Node.js'], '   ')).toEqual(['Node.js']);
    expect(mergeSkillWithDraft(['Node.js'], undefined)).toEqual(['Node.js']);
  });

  it('clears endDate when experience isCurrent is true and preserves location and bullet cleanup', () => {
    const profile = createSampleProfile();
    const exp = profile.experiences[0]!;

    const currentPayload = toUpdatedExperiencePayload(exp, toExperienceDraft(exp));
    expect(currentPayload.location).toBe('Remoto - Brasil');
    expect(currentPayload.isCurrent).toBe(true);
    expect(currentPayload.endDate).toBe('');
    expect(currentPayload.bullets).toEqual([
      { id: 'eb-1', content: 'Reduziu latência em 35%.', sortOrder: 0 },
      { content: 'Liderou migração para Fastify.', sortOrder: 1 }
    ]);

    const pastPayload = toUpdatedExperiencePayload(exp, {
      ...toExperienceDraft(exp),
      isCurrent: false,
      endDate: 'Dez 2024'
    });
    expect(pastPayload.endDate).toBe('Dez 2024');

    const newExpPayload = toNewExperiencePayload(
      {
        company: 'Beta',
        role: 'Tech Lead',
        subtitle: 'Plataforma de pagamentos',
        startDate: 'Fev 2024',
        endDate: 'Out 2025',
        isCurrent: true,
        bullets: [{ content: '  Criou plataforma interna. ' }, { content: '   ' }]
      },
      2
    );
    expect(newExpPayload).toEqual({
      company: 'Beta',
      role: 'Tech Lead',
      subtitle: 'Plataforma de pagamentos',
      location: '',
      startDate: 'Fev 2024',
      endDate: '',
      isCurrent: true,
      sortOrder: 2,
      bullets: [{ content: 'Criou plataforma interna.', sortOrder: 0 }]
    });
  });

  it('round-trips existing experience bullets without mutating the saved profile', () => {
    const experience = createSampleProfile().experiences[0]!;
    const bullet = experience.bullets[0]!;

    const draft = toExperienceDraft(experience);
    draft.bullets[0]!.content = 'Reduziu latência em 50%.';

    expect(bullet.content).toBe('  Reduziu latência em 35%.  ');
    expect(toUpdatedExperiencePayload(experience, draft).bullets[0]).toMatchObject({
      id: bullet.id,
      content: 'Reduziu latência em 50%.'
    });
  });

  it('preserves roleOrContext and temporal fields on project payload and merges skill drafts', () => {
    const profile = createSampleProfile();
    const proj = profile.projects[0]!;

    const projPayload = toUpdatedProjectPayload(proj, toProjectDraft(proj));
    expect(projPayload.roleOrContext).toBe('Criadora e Mantenedora');
    expect(projPayload.startDate).toBe('Jan 2025');
    expect(projPayload.isCurrent).toBe(true);

    const newProjPayload = toNewProjectPayload(
      {
        name: 'CLI ATS',
        url: 'https://cli.dev',
        repoUrl: 'https://github.com/marina/cli',
        techStackText: 'Go, Docker',
        bullets: [{ content: 'Reduziu tempo de build.' }]
      },
      1
    );
    expect(newProjPayload.techStack).toEqual(['Go', 'Docker']);
    expect(newProjPayload.bullets).toEqual([{ content: 'Reduziu tempo de build.', sortOrder: 0 }]);

    expect(
      toSkillCategoryPayload({ name: 'Backend', skills: ['Node.js'] }, 'PostgreSQL', 0)
    ).toEqual({
      name: 'Backend',
      skills: ['Node.js', 'PostgreSQL'],
      sortOrder: 0
    });
  });

  it('validates drafts and existing entities accurately', () => {
    expect(
      validateExperienceDraft({
        company: 'Acme',
        role: 'Dev',
        subtitle: '',
        startDate: '',
        endDate: '',
        isCurrent: false,
        bullets: []
      })
    ).toBeTruthy();
    expect(
      validateProjectDraft({ name: '  ', url: '', repoUrl: '', techStackText: '', bullets: [] })
    ).toBeTruthy();
    expect(validateEducation({ institution: 'USP', degree: '' })).toBeTruthy();
    expect(validateSkillCategory({ name: 'Backend', skills: [] }, 'Node.js')).toBeNull();
    expect(validateSkillCategory({ name: 'Backend', skills: [] }, '   ')).toBeTruthy();
    expect(validateCertification({ name: '' })).toBeTruthy();
    expect(validateLanguage({ name: 'Inglês', proficiency: '' })).toBeTruthy();
  });
});

describe('item editor', () => {
  it('creates independent empty drafts and copies existing item values', () => {
    const first = createItemEditor('skillCategory');
    const second = createItemEditor('skillCategory');
    if (first.type !== 'skillCategory' || second.type !== 'skillCategory')
      throw new Error('wrong type');
    first.draft.skills.push('Svelte');
    expect(second.draft.skills).toEqual([]);

    const item = createSampleProfile().experiences[0]!;
    const editor = editItem({ type: 'experience', item });
    if (editor.type !== 'experience') throw new Error('wrong type');
    editor.draft.bullets[0]!.content = 'Alterado';
    expect(item.bullets[0]!.content).not.toBe('Alterado');
    expect(editor.item).toBe(item);
  });
});
