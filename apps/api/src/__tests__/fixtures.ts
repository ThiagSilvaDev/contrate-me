import type { FullProfile, TailoringPlan } from '@contrate-me/shared';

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
