import {
  ApplicationAnalyticsSchema,
  ApplicationDetailSchema,
  ApplicationSourceInputSchema,
  ApplicationSummaryListSchema,
  ApplicationTrackingSchema,
  EvidenceAnswerAddedResultSchema,
  OkResponseSchema,
  type AddEvidenceAnswerInput,
  type ApplicationSource,
  type ApplicationTracking,
  type ApplicationTrackingInput,
  type ModelChoice
} from '@vitfolio/shared';
import { patchJson, postJson, putJson, request } from './http.js';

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

  listApplications: () => request('/api/applications', undefined, ApplicationSummaryListSchema),
  getApplicationAnalytics: () =>
    request('/api/applications/analytics', undefined, ApplicationAnalyticsSchema),
  /** Registers one thing that happened. */
  updateApplicationTracking: (id: string, input: ApplicationTrackingInput) =>
    patchJson(
      `/api/applications/${encodeURIComponent(id)}/tracking`,
      input,
      ApplicationTrackingSchema
    ),
  /** Puts back what the application had before a change. */
  restoreApplicationTracking: (id: string, tracking: ApplicationTracking) =>
    putJson(
      `/api/applications/${encodeURIComponent(id)}/tracking`,
      tracking,
      ApplicationTrackingSchema
    ),
  /** Where the job was found; null clears it. */
  updateApplicationSource: (id: string, source: ApplicationSource | null) =>
    patchJson(
      `/api/applications/${encodeURIComponent(id)}/source`,
      { source },
      ApplicationSourceInputSchema
    ),
  getApplication: (id: string) =>
    request(`/api/applications/${id}`, undefined, ApplicationDetailSchema),
  deleteApplication: (id: string) =>
    request(`/api/applications/${id}`, { method: 'DELETE' }, OkResponseSchema),

  createApplication: (payload: {
    rawJobText: string;
    model?: ModelChoice['model'];
    reasoning?: ModelChoice['reasoning'];
    /** Omitted = the API uses the active skills; [] = none. */
    instructionSkillIds?: string[];
  }) => postJson('/api/applications', payload, ApplicationDetailSchema),

  /** Writes the user-confirmed text to the Master Profile; nothing is added without this call. */
  addEvidenceAnswer: (id: string, questionId: string, input: AddEvidenceAnswerInput) =>
    postJson(
      `/api/applications/${id}/evidence-questions/${encodeURIComponent(questionId)}/add-to-profile`,
      input,
      EvidenceAnswerAddedResultSchema
    )
};
