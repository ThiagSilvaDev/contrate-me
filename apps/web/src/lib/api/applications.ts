import type {
  AddEvidenceAnswerInput,
  ApplicationAnalytics,
  ApplicationDetail,
  ApplicationSummary,
  ApplicationTracking,
  ApplicationTrackingStatus,
  ModelChoice,
  DensityPreset,
  EvidenceAnswerAddedResult,
  GenerateProgressEvent,
  RequirementFocus,
  TailoringPlan
} from '@contrate-me/shared';
import { parseJsonOrNull, patchJson, postJson, request, toApiError } from './http.js';
import { readSseStream } from './sse.js';

export function getDocxDownloadUrl(id: string): string {
  return `/api/applications/${encodeURIComponent(id)}/download/docx`;
}

export function getPdfDownloadUrl(
  id: string,
  options?: { inline?: boolean; version?: string }
): string {
  const base = `/api/applications/${encodeURIComponent(id)}/download/pdf`;
  const params = new URLSearchParams();
  if (options?.inline) {
    params.set('inline', '1');
  }
  if (options?.version) {
    params.set('v', options.version);
  }
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

export const applicationsApi = {
  getDocxDownloadUrl,
  getDocxText: (id: string) =>
    request<{ text: string }>(`/api/applications/${encodeURIComponent(id)}/docx-text`),
  getPdfDownloadUrl,

  listApplications: () => request<ApplicationSummary[]>('/api/applications'),
  getApplicationAnalytics: () => request<ApplicationAnalytics>('/api/applications/analytics'),
  updateApplicationTracking: (id: string, status: ApplicationTrackingStatus) =>
    patchJson<ApplicationTracking>(`/api/applications/${encodeURIComponent(id)}/tracking`, {
      status
    }),
  getApplication: (id: string) => request<ApplicationDetail>(`/api/applications/${id}`),
  deleteApplication: (id: string) =>
    request<{ ok: boolean }>(`/api/applications/${id}`, { method: 'DELETE' }),

  createApplication: (payload: {
    jobUrl?: string;
    rawJobText?: string;
    model?: ModelChoice['model'];
    reasoning?: ModelChoice['reasoning'];
    /** Omitted = the API uses the active skills; [] = none. */
    instructionSkillIds?: string[];
  }) => postJson<ApplicationDetail>('/api/applications', payload),

  assessFit: (id: string, choice?: ModelChoice) =>
    postJson<ApplicationDetail>(`/api/applications/${id}/assess`, { ...choice }),

  saveFitFocus: (id: string, focus: Record<string, RequirementFocus>) =>
    patchJson<ApplicationDetail>(`/api/applications/${id}/fit`, { focus }),

  generateEvidenceQuestions: (id: string, choice?: ModelChoice) =>
    postJson<ApplicationDetail>(`/api/applications/${id}/evidence-questions`, { ...choice }),

  saveEvidenceAnswer: (id: string, questionId: string, answer: string) =>
    patchJson<ApplicationDetail>(
      `/api/applications/${id}/evidence-questions/${encodeURIComponent(questionId)}`,
      { answer }
    ),

  /** Saves the answer and asks the AI to polish it into a bullet or skill suggestion. */
  polishEvidenceAnswer: (id: string, questionId: string, answer: string, choice?: ModelChoice) =>
    postJson<ApplicationDetail>(
      `/api/applications/${id}/evidence-questions/${encodeURIComponent(questionId)}/polish`,
      { ...choice, answer }
    ),

  /** Writes the user-confirmed text to the Master Profile; nothing is added without this call. */
  addEvidenceAnswer: (id: string, questionId: string, input: AddEvidenceAnswerInput) =>
    postJson<EvidenceAnswerAddedResult>(
      `/api/applications/${id}/evidence-questions/${encodeURIComponent(questionId)}/add-to-profile`,
      input
    ),

  proposeTailoring: (id: string, choice?: ModelChoice) =>
    postJson<ApplicationDetail>(`/api/applications/${id}/propose`, { ...choice }),

  saveTailoringPlan: (id: string, plan: TailoringPlan) =>
    patchJson<ApplicationDetail>(`/api/applications/${id}/plan`, plan),

  refineTailoring: (
    id: string,
    instruction: string,
    choice?: ModelChoice,
    requirementIds?: string[]
  ) =>
    postJson<ApplicationDetail>(`/api/applications/${id}/refine`, {
      instruction,
      ...choice,
      ...(requirementIds?.length ? { requirementIds } : {})
    }),

  async generateStream(
    id: string,
    payload: Partial<ModelChoice> & { densityPreset?: DensityPreset },
    onEvent: (event: GenerateProgressEvent) => void
  ): Promise<ApplicationDetail | null> {
    const res = await fetch(`/api/applications/${id}/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream'
      },
      body: JSON.stringify(payload)
    });

    if (!res.ok || !res.body) {
      throw toApiError(res.status, parseJsonOrNull(await res.text()));
    }

    let finalApp: ApplicationDetail | null = null;
    await readSseStream<GenerateProgressEvent>(res, (evt) => {
      onEvent(evt);
      if (evt.application) {
        finalApp = evt.application;
      }
    });

    return finalApp;
  }
};
