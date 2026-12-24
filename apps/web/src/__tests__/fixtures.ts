import {
  DEFAULT_MODEL_CHOICE,
  DEFAULT_RESUME_SECTION_ORDER,
  type ApplicationDetail,
  type SettingsResponse,
  type TailoringPlan
} from '@vitfolio/shared';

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

/** The settings of someone who has just signed in for the first time. */
export function buildSettings(overrides: Partial<SettingsResponse> = {}): SettingsResponse {
  return {
    defaultModel: DEFAULT_MODEL_CHOICE.model,
    defaultReasoning: DEFAULT_MODEL_CHOICE.reasoning,
    defaultSectionOrder: DEFAULT_RESUME_SECTION_ORDER,
    targetPages: 2,
    monthlyLimitUsd: null,
    providers: { deepseek: true, openai: true },
    welcomeSeenAt: null,
    firstStepsDismissedAt: null,
    ...overrides
  };
}
