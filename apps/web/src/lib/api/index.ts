import { applicationsApi } from './applications.js';
import { chatApi } from './chat.js';
import { profileApi } from './profile.js';
import { settingsApi } from './settings.js';
import { instructionSkillsApi } from './instruction-skills.js';
import { usageApi } from './usage.js';

export { ApiError } from './http.js';

export const api = {
  ...settingsApi,
  ...profileApi,
  ...applicationsApi,
  ...chatApi,
  ...instructionSkillsApi,
  ...usageApi
};
