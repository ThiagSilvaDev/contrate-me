import type { BulletSuggestions, ImproveBulletsInput } from '@vitfolio/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { getFullProfile } from '../repositories/profile-repository.js';
import { getEffectiveDefaultModel } from '../repositories/settings-repository.js';
import type { AiClient } from './ai/index.js';
import { withAiContext } from './ai/ai-context.js';
import { requestSignal } from './ai/request-signal.js';

export interface ProfileWritingServiceDeps {
  db: AppDatabase;
  config: AppConfig;
  ai: AiClient;
  /** Whose profile, model and limits it uses. */
  userId: string;
}

/**
 * Helps one user write the bullets of their Master Profile. It only suggests: the editor
 * keeps the draft, and the profile changes when the person saves the record.
 */
export class ProfileWritingService {
  constructor(private readonly deps: ProfileWritingServiceDeps) {}

  /** Aborting `signal` also stops the request to the AI provider. */
  async improveBullets(
    input: ImproveBulletsInput,
    signal: AbortSignal
  ): Promise<BulletSuggestions> {
    const { db, config, ai, userId } = this.deps;
    const profile = await getFullProfile(db, userId);
    const model = await getEffectiveDefaultModel(db, config, userId);
    return await withAiContext({ userId }, () =>
      requestSignal.run(signal, () => ai.improveBullets({ ...input, profile }, model))
    );
  }
}
