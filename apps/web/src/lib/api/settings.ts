import {
  HealthResponseSchema,
  SettingsResponseSchema,
  type UpdateSettingsInput
} from '@contrate-me/shared';
import { putJson, request } from './http.js';

export const settingsApi = {
  getHealth: () => request('/api/health', undefined, HealthResponseSchema),
  getSettings: () => request('/api/settings', undefined, SettingsResponseSchema),
  updateSettings: (payload: UpdateSettingsInput) =>
    putJson('/api/settings', payload, SettingsResponseSchema)
};
