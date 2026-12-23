import fs from 'node:fs/promises';
import path from 'node:path';

export function sanitizeFilename(input: string): string {
  return (
    input
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 60) || 'curriculo'
  );
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/** The stored file, or null when it is gone; any other read failure is an error. */
export async function readArtifact(filePath: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(filePath);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

export async function deleteArtifact(filePath: string | null): Promise<void> {
  if (!filePath) return;
  await fs.rm(filePath, { force: true }).catch(() => {});
}

/** Deletes a file that must not stay behind: unlike `deleteArtifact`, a failure is an error. */
export async function eraseArtifact(filePath: string): Promise<void> {
  await fs.rm(filePath, { force: true });
}

export async function persistResumeArtifact(
  artifactsDir: string,
  exportId: string,
  format: 'docx' | 'pdf',
  buffer: Buffer
): Promise<string> {
  await fs.mkdir(artifactsDir, { recursive: true });
  const filePath = path.join(artifactsDir, `${exportId}.${format}`);
  try {
    await fs.writeFile(filePath, buffer, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
      await deleteArtifact(filePath);
    }
    throw error;
  }
  return filePath;
}

/** The names `persistResumeArtifact` gives files: a UUID and the format. */
const ARTIFACT_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:docx|pdf)$/i;

/** Where the sweep moves orphan files, inside the artifacts folder. */
export const ARTIFACT_TRASH_DIR = '.trash';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SweepOptions {
  /** Whether the applications table has any row. */
  hasApplications: boolean;
  /** Files modified more recently than this are never touched. Default: 24 hours. */
  minAgeMs?: number;
  /** Trashed files older than this are deleted for good. Default: 30 days. */
  trashRetentionMs?: number;
  now?: number;
}

export interface SweepResult {
  /** Orphan files moved into the trash folder, by their new path. */
  trashed: string[];
  /** Trash entries deleted because they outlived the retention period. */
  purged: string[];
  /** Why the sweep left every file in place, when it did. */
  skipped?: 'no-applications';
}

async function modifiedAt(filePath: string): Promise<number | null> {
  try {
    return (await fs.stat(filePath)).mtimeMs;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** Deletes trash entries last modified before `cutoff`; returns their paths. */
async function purgeTrash(trashDir: string, cutoff: number): Promise<string[]> {
  let names: string[];
  try {
    names = await fs.readdir(trashDir);
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
  const purged: string[] = [];
  for (const name of names) {
    const filePath = path.join(trashDir, name);
    const mtime = await modifiedAt(filePath);
    if (mtime !== null && mtime < cutoff) {
      await fs.rm(filePath, { recursive: true, force: true });
      purged.push(filePath);
    }
  }
  return purged;
}

/**
 * Moves generated files that no application points to any more, such as those left by
 * a crash between writing a file and storing its path, into `<artifactsDir>/.trash/`,
 * and deletes trash entries older than the retention period.
 *
 * It errs on the side of keeping files, since the app may start against the wrong,
 * an empty or a restored database, or share the folder with another instance:
 * - only files named like an export are considered, so anything else stays;
 * - files modified within `minAgeMs` stay, so a generation in flight elsewhere is safe;
 * - nothing moves when there is no application at all but the folder has exports;
 * - orphans are moved, not deleted, so a mistake can be undone by hand.
 */
export async function sweepOrphanArtifacts(
  artifactsDir: string,
  referencedPaths: Iterable<string | null>,
  {
    hasApplications,
    minAgeMs = DAY_MS,
    trashRetentionMs = 30 * DAY_MS,
    now = Date.now()
  }: SweepOptions
): Promise<SweepResult> {
  let names: string[];
  try {
    names = await fs.readdir(artifactsDir);
  } catch (error) {
    if (isNotFound(error)) return { trashed: [], purged: [] };
    throw error;
  }
  const trashDir = path.join(artifactsDir, ARTIFACT_TRASH_DIR);
  const purged = await purgeTrash(trashDir, now - trashRetentionMs);

  const exports = names.filter((name) => ARTIFACT_NAME.test(name));
  if (!hasApplications && exports.length > 0) {
    return { trashed: [], purged, skipped: 'no-applications' };
  }

  // Compared by name as well, so a data folder moved elsewhere keeps its files.
  const referenced = new Set<string>();
  for (const stored of referencedPaths) {
    if (stored) referenced.add(path.basename(stored));
  }
  const trashed: string[] = [];
  for (const name of exports) {
    if (referenced.has(name)) continue;
    const filePath = path.join(artifactsDir, name);
    const mtime = await modifiedAt(filePath);
    if (mtime === null || now - mtime < minAgeMs) continue;
    await fs.mkdir(trashDir, { recursive: true });
    const target = path.join(trashDir, name);
    await fs.rename(filePath, target);
    // The retention period counts from the move, not from when the file was written.
    const movedAt = new Date(now);
    await fs.utimes(target, movedAt, movedAt);
    trashed.push(target);
  }
  return { trashed, purged };
}
