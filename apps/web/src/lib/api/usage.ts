import {
  ApplicationUsageSummarySchema,
  UsageSummarySchema,
  type ApplicationUsageSummary,
  type UsageQuery,
  type UsageSummary
} from '@contrate-me/shared';
import { request } from './http.js';

export const usageApi = {
  getUsage: (query: Partial<UsageQuery> = {}): Promise<UsageSummary> => {
    const params = new URLSearchParams();
    if (query.from) params.set('from', query.from);
    if (query.to) params.set('to', query.to);
    if (query.groupBy) params.set('groupBy', query.groupBy);
    const qs = params.toString();
    return request(`/api/usage${qs ? `?${qs}` : ''}`, undefined, UsageSummarySchema);
  },
  getApplicationUsage: (id: string): Promise<ApplicationUsageSummary> =>
    request(`/api/applications/${id}/usage`, undefined, ApplicationUsageSummarySchema)
};
