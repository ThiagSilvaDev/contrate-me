import type { TailoringPlan } from '@contrate-me/shared';

// Mirrors the plan builders in apps/api/src/__tests__/fixtures.ts: web tests can't import the API's
// test files, and test fixtures don't belong in the shared package's build.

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
