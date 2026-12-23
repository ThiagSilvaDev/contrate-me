import type { BulletProposal, ExperienceProposal, FullProfile, TailoringPlan } from '../index.js';

// The API and the web app keep their own copies of these builders: test files are left out of the
// build of this package, so they cannot be imported from outside it.

/** A fixed timestamp, so fixtures never depend on the clock. */
export const FIXED_TIMESTAMP = '2026-01-01T00:00:00.000Z';

/** An approved plan text whose proposed and final wording equal the original. */
export const planText = (value: string, included = true) => ({
  included,
  original: value,
  proposed: value,
  finalText: value,
  decision: 'approved' as const,
  reason: ''
});

/** A bullet of a plan, named by its text. */
export const planBullet = (id: string, value: string, included = true): BulletProposal => ({
  id,
  ...planText(value, included)
});

/** An experience of a plan with the given bullets. */
export function planExperience(
  id: string,
  bullets: BulletProposal[],
  overrides: Partial<ExperienceProposal> = {}
): ExperienceProposal {
  return {
    id,
    company: 'Acme',
    role: 'Dev',
    period: '2020',
    included: true,
    reason: '',
    bullets,
    ...overrides
  };
}

/** A valid plan with no records selected; overrides replace whole fields. */
export function buildPlan(overrides: Partial<TailoringPlan> = {}): TailoringPlan {
  return {
    matchScore: 80,
    strengths: [],
    gaps: [],
    strategySummary: '',
    summary: planText(''),
    experiences: [],
    projects: [],
    skillCategories: [],
    selectedEducationIds: [],
    selectedCertificationIds: [],
    selectedLanguageIds: [],
    ...overrides
  };
}

type ProfileOverrides = Partial<Omit<FullProfile, 'basics'>> & {
  basics?: Partial<FullProfile['basics']>;
};

/** A valid empty profile; `basics` overrides merge, the other fields replace whole lists. */
export function buildProfile({ basics, ...overrides }: ProfileOverrides = {}): FullProfile {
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
      updatedAt: FIXED_TIMESTAMP,
      ...basics
    },
    experiences: [],
    projects: [],
    educations: [],
    skillCategories: [],
    certifications: [],
    languages: [],
    ...overrides
  };
}
