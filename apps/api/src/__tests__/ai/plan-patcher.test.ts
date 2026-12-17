import { describe, expect, it } from 'vitest';
import { MAX_AI_HEADLINE_LENGTH, type FullProfile } from '@contrate-me/shared';
import { projectProfile, type RewriteRejection } from '../../services/ai/evidence-guard.js';
import {
  applyPlanPatch,
  basePlan,
  planPatchSchema,
  type PlanPatch
} from '../../services/ai/plan-patcher.js';
import { buildProfile } from '../fixtures.js';

const profile: FullProfile = buildProfile({
  basics: {
    headline: 'Desenvolvedora Backend',
    summary: 'Desenvolvedora Node.js com foco em APIs.'
  },
  experiences: [
    {
      id: 'exp-1',
      profileId: 'default-profile',
      company: 'Fintech X',
      role: 'Backend Dev',
      location: 'Remoto',
      startDate: '2022-03',
      endDate: '',
      isCurrent: true,
      sortOrder: 0,
      bullets: [
        { id: 'b-1', experienceId: 'exp-1', content: 'Construiu APIs em Node.js.', sortOrder: 0 },
        { id: 'b-2', experienceId: 'exp-1', content: 'Mentorou a equipe.', sortOrder: 1 }
      ]
    },
    {
      id: 'exp-2',
      profileId: 'default-profile',
      company: 'Agência Y',
      role: 'Dev Júnior',
      location: '',
      startDate: '2019-01',
      endDate: '2022-02',
      isCurrent: false,
      sortOrder: 1,
      bullets: [
        {
          id: 'b-3',
          experienceId: 'exp-2',
          content: 'Usou PostgreSQL em 3 sistemas.',
          sortOrder: 0
        }
      ]
    }
  ],
  projects: [
    {
      id: 'proj-1',
      profileId: 'default-profile',
      name: 'PulseMetrics',
      roleOrContext: 'Autora',
      techStack: ['Docker'],
      startDate: '2024',
      endDate: '',
      isCurrent: true,
      sortOrder: 0,
      url: '',
      repoUrl: '',
      bullets: [
        { id: 'pb-1', projectId: 'proj-1', content: 'Executou serviços em Docker.', sortOrder: 0 }
      ]
    }
  ],
  educations: [
    {
      id: 'edu-1',
      profileId: 'default-profile',
      institution: 'USP',
      degree: 'Bacharelado',
      fieldOfStudy: 'Computação',
      startDate: '2015',
      endDate: '2019',
      sortOrder: 0
    },
    {
      id: 'edu-2',
      profileId: 'default-profile',
      institution: 'FIAP',
      degree: 'MBA',
      fieldOfStudy: '',
      startDate: '2020',
      endDate: '2021',
      sortOrder: 1
    }
  ],
  certifications: [
    {
      id: 'cert-1',
      profileId: 'default-profile',
      name: 'AWS Cloud Practitioner',
      issuer: 'AWS',
      issueDate: '2024',
      url: '',
      sortOrder: 0
    }
  ],
  languages: [
    { id: 'lang-1', profileId: 'default-profile', name: 'Inglês', proficiency: 'B2', sortOrder: 0 }
  ],
  skillCategories: [
    {
      id: 'sk-1',
      profileId: 'default-profile',
      name: 'Backend',
      skills: ['Node.js', 'PostgreSQL', 'JS'],
      sortOrder: 0
    }
  ]
});

const projected = projectProfile(profile);
const KEYWORDS = ['Node.js', 'PostgreSQL', 'Docker', 'Kubernetes'];

/** Applies a patch (parsed like a model answer) over the base plan and collects rejections. */
function patch(input: object, timeline: { id: string; text: string }[] = []) {
  const rejections: RewriteRejection[] = [];
  const plan = applyPlanPatch(
    basePlan(profile),
    planPatchSchema.parse(input) satisfies PlanPatch,
    projected,
    KEYWORDS,
    rejections,
    timeline
  );
  return { plan, rejections };
}

describe('basePlan', () => {
  it('starts from the profile text, approved, with every record and selection included', () => {
    const plan = basePlan(profile);

    expect(plan.summary).toEqual({
      original: profile.basics.summary,
      proposed: profile.basics.summary,
      finalText: profile.basics.summary,
      included: true,
      decision: 'approved',
      reason: ''
    });
    expect(plan.headline?.finalText).toBe('Desenvolvedora Backend');
    expect(plan.matchScore).toBe(0);
    expect(
      plan.experiences.map(({ id, included, company, role }) => [id, included, company, role])
    ).toEqual([
      ['exp-1', true, 'Fintech X', 'Backend Dev'],
      ['exp-2', true, 'Agência Y', 'Dev Júnior']
    ]);
    expect(plan.experiences[0].period).toMatch(/2022/);
    expect(
      plan.experiences[0].bullets.map(({ id, finalText, decision }) => [id, finalText, decision])
    ).toEqual([
      ['b-1', 'Construiu APIs em Node.js.', 'approved'],
      ['b-2', 'Mentorou a equipe.', 'approved']
    ]);
    expect(plan.projects[0]).toMatchObject({
      id: 'proj-1',
      name: 'PulseMetrics',
      techStack: ['Docker']
    });
    expect(plan.skillCategories[0]).toMatchObject({
      id: 'sk-1',
      included: true,
      originalSkills: ['Node.js', 'PostgreSQL', 'JS'],
      proposedSkills: ['Node.js', 'PostgreSQL', 'JS'],
      finalSkills: ['Node.js', 'PostgreSQL', 'JS']
    });
    expect(plan.selectedEducationIds).toEqual(['edu-1', 'edu-2']);
    expect(plan.selectedCertificationIds).toEqual(['cert-1']);
    expect(plan.selectedLanguageIds).toEqual(['lang-1']);
  });

  it('copies the skill lists, so editing the plan never changes the profile', () => {
    const plan = basePlan(profile);
    plan.skillCategories[0].originalSkills.push('Rust');
    plan.skillCategories[0].proposedSkills.push('Go');
    plan.skillCategories[0].finalSkills!.push('Elixir');
    expect(profile.skillCategories[0].skills).toEqual(['Node.js', 'PostgreSQL', 'JS']);
  });
});

describe('applyPlanPatch', () => {
  it('returns the plan unchanged for an empty patch', () => {
    const { plan, rejections } = patch({});
    expect(plan).toEqual(basePlan(profile));
    expect(rejections).toEqual([]);
  });

  it('ignores unknown record and bullet ids', () => {
    const { plan } = patch({
      experiences: [
        { id: 'ghost', included: false },
        {
          id: 'exp-1',
          bullets: [{ id: 'ghost-bullet', proposed: 'Inventou algo.', evidenceIds: ['exp-1'] }]
        }
      ],
      projects: [{ id: 'exp-1', included: false }],
      skillCategories: [{ id: 'ghost', included: false }]
    });
    expect(plan.experiences.map(({ id, included }) => [id, included])).toEqual([
      ['exp-1', true],
      ['exp-2', true]
    ]);
    expect(plan.experiences[0].bullets.map(({ finalText }) => finalText)).toEqual([
      'Construiu APIs em Node.js.',
      'Mentorou a equipe.'
    ]);
    expect(plan.projects[0].included).toBe(true);
    expect(plan.skillCategories[0].included).toBe(true);
  });

  it('excludes records and bullets without changing their text', () => {
    const { plan, rejections } = patch({
      experiences: [
        {
          id: 'exp-2',
          included: false,
          reason: 'Pouco relevante',
          bullets: [{ id: 'b-3', included: false }]
        }
      ],
      projects: [{ id: 'proj-1', included: false }],
      skillCategories: [{ id: 'sk-1', included: false, reason: 'Fora da vaga' }]
    });
    expect(plan.experiences[1]).toMatchObject({ included: false, reason: 'Pouco relevante' });
    expect(plan.experiences[1].bullets[0]).toMatchObject({
      included: false,
      finalText: 'Usou PostgreSQL em 3 sistemas.'
    });
    expect(plan.experiences[0].included).toBe(true);
    expect(plan.projects[0].included).toBe(false);
    expect(plan.skillCategories[0]).toMatchObject({
      included: false,
      reason: 'Fora da vaga',
      finalSkills: ['Node.js', 'PostgreSQL', 'JS']
    });
    expect(rejections).toEqual([]);
  });

  it('accepts a rewrite citing its own sources and records the cited ids', () => {
    const { plan, rejections } = patch({
      experiences: [
        {
          id: 'exp-1',
          bullets: [
            { id: 'b-1', proposed: 'Desenvolveu APIs em Node.js.', evidenceIds: ['b-1', 'exp-1'] }
          ]
        }
      ]
    });
    expect(plan.experiences[0].bullets[0]).toMatchObject({
      original: 'Construiu APIs em Node.js.',
      finalText: 'Desenvolveu APIs em Node.js.',
      decision: 'approved',
      evidenceIds: ['b-1', 'exp-1']
    });
    expect(rejections).toEqual([]);
  });

  it('rejects a rewrite without evidence ids or citing ids that do not exist, but keeps its include toggle', () => {
    const { plan, rejections } = patch({
      summary: { proposed: 'Desenvolvedora de APIs.', evidenceIds: [] },
      experiences: [
        {
          id: 'exp-1',
          bullets: [
            {
              id: 'b-2',
              included: false,
              proposed: 'Mentorou a equipe toda.',
              evidenceIds: ['b-2', 'nao-existe']
            }
          ]
        }
      ]
    });
    expect(plan.summary.finalText).toBe(profile.basics.summary);
    expect(plan.experiences[0].bullets[1]).toMatchObject({
      included: false,
      finalText: 'Mentorou a equipe.'
    });
    expect(rejections).toEqual([
      expect.objectContaining({ id: 'summary', reason: 'evidence' }),
      { id: 'b-2', reason: 'evidence', allowedIds: ['exp-1', 'b-1', 'b-2'] }
    ]);
  });

  it('lets only the summary cite the computed timeline, never a bullet', () => {
    const timeline = [{ id: 'timeline-total', text: '7 anos de experiência', years: 7 }];
    const { plan, rejections } = patch(
      {
        summary: {
          proposed: 'Desenvolvedora Node.js com 7 anos de experiência.',
          evidenceIds: ['default-profile', 'timeline-total']
        },
        experiences: [
          {
            id: 'exp-1',
            bullets: [
              {
                id: 'b-2',
                proposed: 'Mentorou a equipe por 7 anos.',
                evidenceIds: ['b-2', 'timeline-total']
              }
            ]
          }
        ]
      },
      timeline
    );
    expect(plan.summary.finalText).toBe('Desenvolvedora Node.js com 7 anos de experiência.');
    expect(plan.experiences[0].bullets[1].finalText).toBe('Mentorou a equipe.');
    expect(rejections).toEqual([expect.objectContaining({ id: 'b-2', reason: 'evidence' })]);
  });

  it('rejects a headline longer than the limit and keeps the rest of the patch', () => {
    const { plan, rejections } = patch({
      headline: { proposed: 'Backend '.repeat(20), evidenceIds: ['default-profile'] },
      experiences: [{ id: 'exp-2', included: false }]
    });
    expect(plan.headline?.finalText).toBe('Desenvolvedora Backend');
    expect(plan.experiences[1].included).toBe(false);
    expect(rejections).toEqual([
      { id: 'headline', reason: 'length', limit: MAX_AI_HEADLINE_LENGTH }
    ]);
  });

  it('accepts a grounded headline within the limit', () => {
    const { plan } = patch({
      headline: { proposed: 'Desenvolvedora Backend Node.js', evidenceIds: ['default-profile'] }
    });
    expect(plan.headline?.finalText).toBe('Desenvolvedora Backend Node.js');
  });

  it('keeps only stored skills, in the stored spelling, and can empty a category', () => {
    const picked = patch({
      skillCategories: [
        {
          id: 'sk-1',
          proposedSkills: ['Postgres', 'JavaScript', 'Kubernetes', 'node.js', 'Node.js']
        }
      ]
    }).plan.skillCategories[0];
    expect(picked).toMatchObject({
      proposedSkills: ['PostgreSQL', 'JS', 'Node.js'],
      finalSkills: ['PostgreSQL', 'JS', 'Node.js'],
      originalSkills: ['Node.js', 'PostgreSQL', 'JS']
    });

    const onlyNew = patch({ skillCategories: [{ id: 'sk-1', proposedSkills: ['Kubernetes'] }] })
      .plan.skillCategories[0];
    expect(onlyNew.finalSkills).toEqual(['Node.js', 'PostgreSQL', 'JS']);

    const emptied = patch({ skillCategories: [{ id: 'sk-1', proposedSkills: [] }] }).plan
      .skillCategories[0];
    expect(emptied.finalSkills).toEqual([]);
  });

  it('selects only known education, certification and language ids', () => {
    const { plan } = patch({
      selectedEducationIds: ['edu-2', 'ghost', 'edu-2'],
      selectedCertificationIds: ['ghost'],
      selectedLanguageIds: []
    });
    expect(plan.selectedEducationIds).toEqual(['edu-2']);
    // Only unknown ids: the current selection is kept.
    expect(plan.selectedCertificationIds).toEqual(['cert-1']);
    // An explicit empty list clears the selection.
    expect(plan.selectedLanguageIds).toEqual([]);
  });

  it('works without a rejection list', () => {
    const plan = applyPlanPatch(
      basePlan(profile),
      planPatchSchema.parse({ summary: { proposed: 'Algo novo.', evidenceIds: [] } }),
      projected,
      KEYWORDS
    );
    expect(plan.summary.finalText).toBe(profile.basics.summary);
  });
});
