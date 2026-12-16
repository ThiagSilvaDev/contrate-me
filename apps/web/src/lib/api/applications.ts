import type {
  AddEvidenceAnswerInput,
  ApplicationAnalytics,
  ApplicationDetail,
  ApplicationSummary,
  ApplicationTracking,
  ApplicationTrackingStatus,
  ModelChoice,
  EvidenceAnswerAddedResult
} from '@contrate-me/shared';
import { patchJson, postJson, request } from './http.js';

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

  /** Writes the user-confirmed text to the Master Profile; nothing is added without this call. */
  addEvidenceAnswer: (id: string, questionId: string, input: AddEvidenceAnswerInput) =>
    postJson<EvidenceAnswerAddedResult>(
      `/api/applications/${id}/evidence-questions/${encodeURIComponent(questionId)}/add-to-profile`,
      input
    )
};
