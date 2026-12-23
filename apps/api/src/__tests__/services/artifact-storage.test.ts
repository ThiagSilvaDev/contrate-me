import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as applicationRepo from '../../repositories/application-repository.js';
import { getProfileId } from '../../repositories/profile-repository.js';
import {
  ARTIFACT_TRASH_DIR,
  deleteArtifact,
  eraseArtifact,
  persistResumeArtifact
} from '../../services/artifact-storage.js';
import { sweepArtifacts } from '../../services/artifact-sweep.js';
import { FIXED_TIMESTAMP } from '../fixtures.js';
import { createTestDatabase, type TestDatabaseHandle } from '../test-helpers.js';

const EXPORT_ID = '11111111-1111-4111-8111-111111111111';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'contrate-me-artifacts-'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

describe('persistResumeArtifact', () => {
  it('creates the folder and a file only the server can read', async () => {
    const folder = path.join(dir, 'new', 'artifacts');
    const file = await persistResumeArtifact(folder, EXPORT_ID, 'docx', Buffer.from('word'));
    expect(file).toBe(path.join(folder, `${EXPORT_ID}.docx`));
    expect(await fs.readFile(file, 'utf8')).toBe('word');
    expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
  });

  it('never overwrites a stored file, and does not delete it either', async () => {
    const file = await persistResumeArtifact(dir, EXPORT_ID, 'pdf', Buffer.from('first'));
    await expect(
      persistResumeArtifact(dir, EXPORT_ID, 'pdf', Buffer.from('second'))
    ).rejects.toMatchObject({ code: 'EEXIST' });
    expect(await fs.readFile(file, 'utf8')).toBe('first');
  });

  it('removes a file it could only write in part', async () => {
    const writeFile = fs.writeFile.bind(fs);
    vi.spyOn(fs, 'writeFile').mockImplementationOnce(async (file) => {
      await writeFile(file, 'half');
      throw Object.assign(new Error('no space left'), { code: 'ENOSPC' });
    });
    await expect(
      persistResumeArtifact(dir, EXPORT_ID, 'pdf', Buffer.from('whole'))
    ).rejects.toMatchObject({ code: 'ENOSPC' });
    expect(await fs.readdir(dir)).toEqual([]);
  });
});

describe('Deleting files', () => {
  it('ignores a failed clean-up, but reports data that had to go and did not', async () => {
    // Neither removes folders, so a folder stands for a file that cannot be deleted.
    const stuck = path.join(dir, 'stuck');
    await fs.mkdir(stuck);
    await expect(deleteArtifact(stuck)).resolves.toBeUndefined();
    await expect(eraseArtifact(stuck)).rejects.toThrow();
  });

  it('counts a file that is already gone as erased', async () => {
    await expect(eraseArtifact(path.join(dir, 'missing.pdf'))).resolves.toBeUndefined();
  });
});

describe('sweepArtifacts', () => {
  let database: TestDatabaseHandle;

  beforeEach(async () => {
    database = await createTestDatabase();
  });

  afterEach(async () => {
    await database.close();
  });

  /** An export written days ago, past the time new files are left alone. */
  async function oldExport(exportId: string, format: 'docx' | 'pdf'): Promise<string> {
    const file = await persistResumeArtifact(dir, exportId, format, Buffer.from(format));
    const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await fs.utimes(file, old, old);
    return file;
  }

  async function applicationOf(userId: string, files: { pdfPath?: string; docxPath?: string }) {
    await applicationRepo.insert(database.db, {
      id: `application-of-${userId}`,
      profileId: await getProfileId(database.db, userId),
      rawJobText: 'Vaga',
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
      ...files
    });
  }

  it('keeps the files of every person and trashes only what nobody points to', async () => {
    const { db, userId } = database;
    await db.user.create({ data: { id: 'user-ana', email: 'ana@exemplo.com', name: 'Ana' } });
    const mine = await oldExport(EXPORT_ID, 'pdf');
    const hers = await oldExport('22222222-2222-4222-8222-222222222222', 'docx');
    const orphan = await oldExport('33333333-3333-4333-8333-333333333333', 'pdf');
    await applicationOf(userId, { pdfPath: mine });
    await applicationOf('user-ana', { docxPath: hers });

    const trashed = path.join(dir, ARTIFACT_TRASH_DIR, path.basename(orphan));
    expect(await sweepArtifacts(db, dir)).toEqual({ trashed: [trashed], purged: [] });
    expect((await fs.readdir(dir)).sort()).toEqual(
      [ARTIFACT_TRASH_DIR, path.basename(mine), path.basename(hers)].sort()
    );
  });

  it('touches nothing when the database has no applications, which may be the wrong one', async () => {
    const file = await oldExport(EXPORT_ID, 'pdf');
    expect(await sweepArtifacts(database.db, dir)).toMatchObject({ skipped: 'no-applications' });
    expect(await fs.readdir(dir)).toEqual([path.basename(file)]);
  });
});
