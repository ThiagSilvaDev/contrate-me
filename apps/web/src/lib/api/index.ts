import { applicationsApi } from './applications.js';
import { chatApi } from './chat.js';
import { profileApi } from './profile.js';
import { settingsApi } from './settings.js';
import { instructionSkillsApi } from './instruction-skills.js';
import { adminApi } from './admin.js';
import { sessionApi } from './session.js';
import { usageApi } from './usage.js';

export { ApiError } from './http.js';

export const api = {
  ...settingsApi,
  ...profileApi,
  ...applicationsApi,
  ...chatApi,
  ...instructionSkillsApi,
  ...usageApi,
  ...sessionApi,
  ...adminApi
};
