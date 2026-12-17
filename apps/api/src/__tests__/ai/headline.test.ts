import { describe, expect, it } from 'vitest';
import {
  MAX_AI_HEADLINE_LENGTH,
  buildResumeDataFromPlan,
  planHeadline,
  planProfileDrift,
  TailoringPlanSchema,
  withPlanHeadline,
  type FullProfile,
  type TailoringPlan
} from '@contrate-me/shared';
import {
  applyPlanPatch,
  basePlan,
  planPatchSchema,
  projectProfile,
  rejectedRewritesFeedback,
  type RewriteRejection
} from '../../services/ai/index.js';
import { timelineEvidence } from '../../services/ai/timeline.js';

const profile = {
  basics: {
    id: 'default-profile',
    fullName: 'Ana Costa',
    headline: 'Desenvolvedora',
    email: '',
    phone: '',
    location: '',
    linkedinUrl: '',
    githubUrl: '',
    portfolioUrl: '',
    summary: 'Desenvolvedora de APIs.',
    updatedAt: ''
  },
  experiences: [
    {
      id: 'exp-1',
      profileId: 'default-profile',
      company: 'Fintech X',
      role: 'Engenheira de Software Backend',
      location: '',
      startDate: '2019-01',
      endDate: '',
      isCurrent: true,
      sortOrder: 0,
      bullets: [
        {
          id: 'b-1',
          experienceId: 'exp-1',
          content: 'Construiu APIs em Node.js na AWS.',
          sortOrder: 0
        }
      ]
    }
  ],
  projects: [],
  educations: [],
  skillCategories: [
    {
      id: 'sk-1',
      profileId: 'default-profile',
      name: 'Backend',
      skills: ['Node.js', 'AWS'],
      sortOrder: 0
    }
  ],
  certifications: [],
  languages: []
} as FullProfile;

const projected = projectProfile(profile);
const keywords = ['Node.js', 'AWS', 'Kubernetes'];

function proposeHeadline(proposed: string, evidenceIds: string[], timeline = false) {
  const rejections: RewriteRejection[] = [];
  const evidence = timeline ? timelineEvidence(projected, new Date(2026, 11, 1), ['Node.js']) : [];
  const plan = applyPlanPatch(
    basePlan(profile),
    planPatchSchema.parse({ headline: { proposed, evidenceIds } }),
    projected,
    keywords,
    rejections,
    evidence
  );
  return { headline: plan.headline!, rejections, plan };
}

describe('headline proposal', () => {
  it('starts from the profile headline in the base plan', () => {
    expect(basePlan(profile).headline).toMatchObject({
      included: true,
      original: 'Desenvolvedora',
      proposed: 'Desenvolvedora'
    });
  });

  it('accepts an evidence-backed headline citing any profile record', () => {
    const { headline, rejections } = proposeHeadline(
      'Engenheira de Software Backend | Node.js · AWS',
      ['exp-1', 'sk-1']
    );
    expect(rejections).toEqual([]);
    expect(headline).toMatchObject({
      proposed: 'Engenheira de Software Backend | Node.js · AWS',
      decision: 'approved'
    });
  });

  it('may cite timeline evidence like the summary', () => {
    const evidence = timelineEvidence(projected, new Date(2026, 11, 1), ['Node.js']);
    const years = evidence.find(({ id }) => id === 'timeline-total')!;
    const count = years.text.match(/\d+/)![0];
    const { headline, rejections } = proposeHeadline(
      `Engenheira Backend com ${count} anos | Node.js`,
      ['exp-1', 'b-1', years.id],
      true
    );
    expect(rejections).toEqual([]);
    expect(headline.proposed).toContain(count);
  });

  it('rejects terms and numbers missing from the cited sources', () => {
    const term = proposeHeadline('Engenheira Backend | Node.js · Kubernetes', ['exp-1', 'b-1']);
    expect(term.rejections).toEqual([
      { id: 'headline', reason: 'term', values: [expect.stringMatching(/^kubernetes$/i)] }
    ]);
    expect(term.headline.proposed).toBe('Desenvolvedora');

    const number = proposeHeadline('Engenheira Backend com 10 anos', ['exp-1']);
    expect(number.rejections).toEqual([{ id: 'headline', reason: 'number', values: ['10'] }]);

    const uncited = proposeHeadline('Engenheira Backend', []);
    expect(uncited.rejections).toEqual([
      { id: 'headline', reason: 'evidence', allowedIds: expect.any(Array) }
    ]);
  });

  it(`rejects headlines longer than ${MAX_AI_HEADLINE_LENGTH} characters`, () => {
    const long = `Engenheira de Software Backend ${'Node.js '.repeat(15)}`.trim();
    const { headline, rejections } = proposeHeadline(long, ['exp-1']);
    expect(rejections).toEqual([
      { id: 'headline', reason: 'length', limit: MAX_AI_HEADLINE_LENGTH }
    ]);
    expect(headline.proposed).toBe('Desenvolvedora');
    expect(rejectedRewritesFeedback(rejections)).toContain(
      `headline: longer than ${MAX_AI_HEADLINE_LENGTH} characters`
    );
  });

  it('prints the accepted headline, the original one, or the user edit', () => {
    const { plan } = proposeHeadline('Engenheira de Software Backend | Node.js', ['exp-1', 'b-1']);
    expect(buildResumeDataFromPlan(profile, plan).basics.headline).toBe(
      'Engenheira de Software Backend | Node.js'
    );
    const kept = { ...plan, headline: { ...plan.headline!, decision: 'original' as const } };
    expect(buildResumeDataFromPlan(profile, kept).basics.headline).toBe('Desenvolvedora');
    const edited = {
      ...plan,
      headline: { ...plan.headline!, decision: 'edited' as const, finalText: 'Backend Node.js' }
    };
    expect(buildResumeDataFromPlan(profile, edited).basics.headline).toBe('Backend Node.js');
  });

  it('counts a changed profile headline as drift', () => {
    const plan = basePlan(profile);
    const changed = { ...profile, basics: { ...profile.basics, headline: 'Arquiteta' } };
    expect(planProfileDrift(plan, profile).changed).toBe(0);
    expect(planProfileDrift(plan, changed).changed).toBe(1);
  });
});

describe('plans stored before the headline proposal', () => {
  const { headline: _headline, ...legacy } = basePlan(profile);

  it('still parse, and the headline item is never excludable', () => {
    const parsed = TailoringPlanSchema.parse(JSON.parse(JSON.stringify(legacy)));
    expect(parsed.headline).toBeUndefined();
    const excluded = TailoringPlanSchema.parse({
      ...legacy,
      headline: { ...basePlan(profile).headline, included: false }
    });
    expect(excluded.headline?.included).toBe(true);
  });

  it('print the profile headline', () => {
    const plan = legacy as TailoringPlan;
    expect(buildResumeDataFromPlan(profile, plan).basics.headline).toBe('Desenvolvedora');
    expect(planHeadline(plan, profile.basics)).toMatchObject({
      original: 'Desenvolvedora',
      decision: 'approved'
    });
  });

  it('turn a legacy headline edit into an edited headline item', () => {
    const plan = {
      ...legacy,
      resumeEdits: { basics: { headline: 'Dev Backend', location: 'Recife' } }
    } as TailoringPlan;
    expect(buildResumeDataFromPlan(profile, plan).basics.headline).toBe('Dev Backend');

    const migrated = withPlanHeadline(plan, profile.basics);
    expect(migrated.headline).toMatchObject({
      original: 'Desenvolvedora',
      decision: 'edited',
      finalText: 'Dev Backend'
    });
    expect(migrated.resumeEdits).toEqual({ basics: { location: 'Recife' } });
    expect(buildResumeDataFromPlan(profile, migrated).basics.headline).toBe('Dev Backend');

    const onlyHeadline = { ...legacy, resumeEdits: { basics: { headline: 'Dev' } } };
    expect('resumeEdits' in withPlanHeadline(onlyHeadline as TailoringPlan, profile.basics)).toBe(
      false
    );
  });
});
