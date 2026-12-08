import type { HealthResponse, SettingsResponse, UpdateSettingsInput } from '@contrate-me/shared';
import { putJson, request } from './http.js';

export const settingsApi = {
  getHealth: () => request<HealthResponse>('/api/health'),
  getSettings: () => request<SettingsResponse>('/api/settings'),
  updateSettings: (payload: UpdateSettingsInput) =>
    putJson<SettingsResponse>('/api/settings', payload)
};
