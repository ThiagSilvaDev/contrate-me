import {
  AdminSettingsSchema,
  InviteListSchema,
  InviteRequestListSchema,
  InviteResultSchema,
  type CreateInviteInput,
  type UpdateAdminSettingsInput,
  type UpdateInviteInput
} from '@vitfolio/shared';
import { patchJson, postJson, putJson, request } from './http.js';

const inviteUrl = (id: string) => `/api/admin/invites/${encodeURIComponent(id)}`;

/** Only answers admins. Every invite change returns the whole list. */
export const adminApi = {
  getAdminSettings: () => request('/api/admin/settings', undefined, AdminSettingsSchema),
  updateAdminSettings: (payload: UpdateAdminSettingsInput) =>
    putJson('/api/admin/settings', payload, AdminSettingsSchema),
  listInvites: () => request('/api/admin/invites', undefined, InviteListSchema),
  createInvite: (payload: CreateInviteInput) =>
    postJson('/api/admin/invites', payload, InviteResultSchema),
  updateInvite: (id: string, payload: UpdateInviteInput) =>
    patchJson(inviteUrl(id), payload, InviteListSchema),
  removeInvite: (id: string) => request(inviteUrl(id), { method: 'DELETE' }, InviteListSchema),
  resendInvite: (id: string) =>
    request(`${inviteUrl(id)}/email`, { method: 'POST' }, InviteResultSchema),
  /** Deletes for good everything of someone already removed. */
  deletePerson: (id: string) =>
    request(`${inviteUrl(id)}/data`, { method: 'DELETE' }, InviteListSchema),
  listInviteRequests: () =>
    request('/api/admin/invite-requests', undefined, InviteRequestListSchema),
  discardInviteRequest: (id: string) =>
    request(
      `/api/admin/invite-requests/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      InviteRequestListSchema
    )
};
