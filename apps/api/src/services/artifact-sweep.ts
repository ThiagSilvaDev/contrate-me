import type { AppDatabase } from '../db/client.js';
import * as applicationRepo from '../repositories/application-repository.js';
import { sweepOrphanArtifacts, type SweepResult } from './artifact-storage.js';

/**
 * Moves generated files that no application of any user points to, such as those a crash
 * left between writing a file and storing its path, into the artifacts trash folder. Meant
 * for startup, when nothing generates. See `sweepOrphanArtifacts` for the safeguards.
 */
export async function sweepArtifacts(db: AppDatabase, artifactsDir: string): Promise<SweepResult> {
  return sweepOrphanArtifacts(artifactsDir, await applicationRepo.listArtifactPaths(db), {
    hasApplications: await applicationRepo.hasAny(db)
  });
}
