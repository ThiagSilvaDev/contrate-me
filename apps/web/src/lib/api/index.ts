import { applicationsApi } from './applications.js';
import { profileApi } from './profile.js';
import { settingsApi } from './settings.js';
import { instructionSkillsApi } from './instruction-skills.js';

export { ApiError } from './http.js';

export const api = {
  ...settingsApi,
  ...profileApi,
  ...applicationsApi,
  ...instructionSkillsApi
};
