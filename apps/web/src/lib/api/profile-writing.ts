import { BulletSuggestionsSchema, type ImproveBulletsInput } from '@vitfolio/shared';
import { request } from './http.js';

export const profileWritingApi = {
  /** Suggests bullets for the draft in an editor; aborting the signal also stops the AI. */
  improveBullets: (payload: ImproveBulletsInput, signal?: AbortSignal) =>
    request(
      '/api/profile/bullet-suggestions',
      { method: 'POST', body: JSON.stringify(payload), signal },
      BulletSuggestionsSchema
    )
};
