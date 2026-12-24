import {
  FullProfileSchema,
  ProfileImportDraftSchema,
  type ImportCvTextInput,
  type ProfileImportInput
} from '@vitfolio/shared';
import { postJson, request } from './http.js';

/** Importing an existing CV into the Master Profile. */
export const profileImportApi = {
  /** Organizes the text of a CV into a draft; stores nothing. */
  draftProfileImport: (text: string, signal?: AbortSignal) =>
    request(
      '/api/profile/import/draft',
      {
        method: 'POST',
        body: JSON.stringify({ text } satisfies ImportCvTextInput),
        signal
      },
      ProfileImportDraftSchema
    ),
  saveProfileImport: (input: ProfileImportInput) =>
    postJson('/api/profile/import', input, FullProfileSchema)
};
