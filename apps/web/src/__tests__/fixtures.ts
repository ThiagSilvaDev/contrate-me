import { DEFAULT_MODEL_CHOICE, type ApplicationDetail, type TailoringPlan } from '@vitfolio/shared';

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

/** An application that matches `ApplicationDetailSchema`; overrides replace whole fields. */
export function buildApplicationDetail(
  overrides: Partial<ApplicationDetail> = {}
): ApplicationDetail {
  return {
    id: 'app',
    jobUrl: null,
    jobTitle: 'Desenvolvedora',
    companyName: 'Empresa',
    matchScore: null,
    pageCount: null,
    densityPreset: 'normal',
    modelUsed: DEFAULT_MODEL_CHOICE.model,
    reasoningUsed: DEFAULT_MODEL_CHOICE.reasoning,
    status: 'analyzed',
    hasPdf: false,
    tracking: {
      submittedAt: null,
      respondedAt: null,
      interviewAt: null,
      offerAt: null,
      outcome: null,
      outcomeAt: null
    },
    source: null,
    createdAt: '2026-12-15T10:00:00.000Z',
    updatedAt: '2026-12-15T10:00:00.000Z',
    rawJobText: '',
    jobAnalysis: null,
    tailoringPlan: null,
    tailoredData: null,
    ...overrides
  };
}
