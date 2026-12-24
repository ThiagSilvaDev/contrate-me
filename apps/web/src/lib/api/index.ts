import { applicationsApi } from './applications.js';
import { chatApi } from './chat.js';
import { profileApi } from './profile.js';
import { profileWritingApi } from './profile-writing.js';
import { profileImportApi } from './profile-import.js';
import { settingsApi } from './settings.js';
import { instructionSkillsApi } from './instruction-skills.js';
import { adminApi } from './admin.js';
import { sessionApi } from './session.js';
import { usageApi } from './usage.js';

export { ApiError } from './http.js';

export const api = {
  ...settingsApi,
  ...profileApi,
  ...profileWritingApi,
  ...profileImportApi,
  ...applicationsApi,
  ...chatApi,
  ...instructionSkillsApi,
  ...usageApi,
  ...sessionApi,
  ...adminApi
};
