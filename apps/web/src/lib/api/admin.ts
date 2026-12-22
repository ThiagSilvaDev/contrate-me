import {
  AdminSettingsSchema,
  InviteListSchema,
  type CreateInviteInput,
  type UpdateAdminSettingsInput,
  type UpdateInviteInput
} from '@contrate-me/shared';
import { patchJson, postJson, putJson, request } from './http.js';

const inviteUrl = (id: string) => `/api/admin/invites/${encodeURIComponent(id)}`;

/** Only answers admins. Every invite change returns the whole list. */
export const adminApi = {
  getAdminSettings: () => request('/api/admin/settings', undefined, AdminSettingsSchema),
  updateAdminSettings: (payload: UpdateAdminSettingsInput) =>
    putJson('/api/admin/settings', payload, AdminSettingsSchema),
  listInvites: () => request('/api/admin/invites', undefined, InviteListSchema),
  createInvite: (payload: CreateInviteInput) =>
    postJson('/api/admin/invites', payload, InviteListSchema),
  updateInvite: (id: string, payload: UpdateInviteInput) =>
    patchJson(inviteUrl(id), payload, InviteListSchema),
  removeInvite: (id: string) => request(inviteUrl(id), { method: 'DELETE' }, InviteListSchema)
};
