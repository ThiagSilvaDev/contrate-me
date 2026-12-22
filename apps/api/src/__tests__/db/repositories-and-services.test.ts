import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { HttpError, parseBodyOrThrow } from '../../lib/http-error.js';
import {
  createExperience,
  createProject,
  getFullProfile,
  updateExperience,
  updateProject
} from '../../repositories/profile-repository.js';
import {
  deleteArtifact,
  persistResumeArtifact,
  readArtifact,
  sanitizeFilename,
  sweepOrphanArtifacts
} from '../../services/artifact-storage.js';
import { parseJsonOrNull, safeParseStringArray } from '../../lib/json.js';
import { KeyedMutex } from '../../lib/keyed-mutex.js';
import { parseJobAnalysis } from '../../repositories/application-repository.js';
import { createTestDatabase, type TestDatabaseHandle } from '../test-helpers.js';

/** Postgres refuses this character, so writing the bullet fails. */
const UNSTORABLE = 'a\u0000b';

describe('repositories and helpers', () => {
  let dbHandle: TestDatabaseHandle;
  let tempDir: string;

  beforeEach(async () => {
    dbHandle = await createTestDatabase();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'contrate-me-unit-'));
  });

  afterEach(async () => {
    await dbHandle.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('reads job analyses stored before structured requirements and eligibility', () => {
    const legacy = JSON.stringify({
      title: 'Dev',
      company: 'Acme',
      location: 'Remoto',
      seniority: 'Pleno',
      summary: '',
      mustHaveRequirements: ['TypeScript'],
      niceToHaveRequirements: ['Docker'],
      keywords: ['TypeScript'],
      technologies: ['TypeScript'],
      responsibilities: []
    });
    expect(parseJobAnalysis(legacy)).toMatchObject({
      mustHaveRequirements: [{ text: 'TypeScript' }],
      niceToHaveRequirements: [{ text: 'Docker' }],
      eligibility: []
    });
    expect(parseJobAnalysis(null)).toBeNull();
    expect(parseJobAnalysis('{"title":""}')).toBeNull();
  });

  it('rolls back createExperience and updateExperience atomically when a bullet write fails', async () => {
    await expect(
      createExperience(dbHandle.db, dbHandle.userId, {
        company: 'Acme',
        role: 'Engineer',
        location: '',
        startDate: '2023',
        endDate: '',
        isCurrent: true,
        sortOrder: 0,
        bullets: [
          { content: 'Primeiro bullet', sortOrder: 0 },
          { content: UNSTORABLE, sortOrder: 1 }
        ]
      })
    ).rejects.toThrow();

    expect((await getFullProfile(dbHandle.db, dbHandle.userId)).experiences).toHaveLength(0);

    const expId = await createExperience(dbHandle.db, dbHandle.userId, {
      company: 'Original Co',
      role: 'Dev',
      location: '',
      startDate: '2022',
      endDate: '2024',
      isCurrent: false,
      sortOrder: 0,
      bullets: [{ id: 'b-1', content: 'Bullet intacto', sortOrder: 0 }]
    });

    await expect(
      updateExperience(dbHandle.db, dbHandle.userId, expId, {
        company: 'Corrupted Co',
        role: 'Lead',
        location: '',
        startDate: '2022',
        endDate: '2024',
        isCurrent: false,
        sortOrder: 0,
        bullets: [
          { content: 'A', sortOrder: 0 },
          { content: UNSTORABLE, sortOrder: 1 }
        ]
      })
    ).rejects.toThrow();

    const profile = await getFullProfile(dbHandle.db, dbHandle.userId);
    expect(profile.experiences).toHaveLength(1);
    expect(profile.experiences[0].company).toBe('Original Co');
    expect(profile.experiences[0].bullets).toHaveLength(1);
    expect(profile.experiences[0].bullets[0].content).toBe('Bullet intacto');
  });

  it('rolls back createProject and updateProject atomically when a bullet write fails', async () => {
    await expect(
      createProject(dbHandle.db, dbHandle.userId, {
        name: 'Projeto Falho',
        roleOrContext: '',
        url: '',
        repoUrl: '',
        techStack: ['TS'],
        startDate: '2024',
        endDate: '',
        isCurrent: true,
        sortOrder: 0,
        bullets: [
          { content: 'Bullet 1', sortOrder: 0 },
          { content: UNSTORABLE, sortOrder: 1 }
        ]
      })
    ).rejects.toThrow();

    expect((await getFullProfile(dbHandle.db, dbHandle.userId)).projects).toHaveLength(0);

    const projId = await createProject(dbHandle.db, dbHandle.userId, {
      name: 'Projeto Bom',
      roleOrContext: '',
      url: '',
      repoUrl: '',
      techStack: ['TS'],
      startDate: '2024',
      endDate: '2025',
      isCurrent: false,
      sortOrder: 0,
      bullets: [{ id: 'pb-1', content: 'Bullet preservado', sortOrder: 0 }]
    });

    await expect(
      updateProject(dbHandle.db, dbHandle.userId, projId, {
        name: 'Projeto Corrompido',
        roleOrContext: '',
        url: '',
        repoUrl: '',
        techStack: ['Rust'],
        startDate: '2024',
        endDate: '2025',
        isCurrent: false,
        sortOrder: 0,
        bullets: [
          { content: 'A', sortOrder: 0 },
          { content: UNSTORABLE, sortOrder: 1 }
        ]
      })
    ).rejects.toThrow();

    const profile = await getFullProfile(dbHandle.db, dbHandle.userId);
    expect(profile.projects).toHaveLength(1);
    expect(profile.projects[0].name).toBe('Projeto Bom');
    expect(profile.projects[0].bullets).toHaveLength(1);
    expect(profile.projects[0].bullets[0].content).toBe('Bullet preservado');
  });

  it('persists, reads, deletes PDF artifacts and sanitizes filenames', async () => {
    expect(sanitizeFilename('Ação & Café — Sênior 2025!')).toBe('acao-cafe-senior-2025');
    expect(sanitizeFilename('!!!')).toBe('curriculo');

    const savedPath = await persistResumeArtifact(
      tempDir,
      'app-123',
      'pdf',
      Buffer.from('%PDF-1.4 sample')
    );
    const readBuf = await readArtifact(savedPath);
    expect(readBuf?.toString('utf8')).toBe('%PDF-1.4 sample');

    await deleteArtifact(savedPath);
    expect(await readArtifact(savedPath)).toBeNull();
    await expect(deleteArtifact(null)).resolves.toBeUndefined();
  });

  it('reports a read failure other than a missing file', async () => {
    // Reading a directory fails with EISDIR, which must not look like a missing file.
    await expect(readArtifact(tempDir)).rejects.toThrow();
  });

  describe('orphan artifact sweep', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const now = Date.UTC(2026, 5, 1);
    const keptId = '11111111-1111-4111-8111-111111111111';
    const orphanId = '22222222-2222-4222-8222-222222222222';
    const freshId = '33333333-3333-4333-8333-333333333333';

    async function writeAged(id: string, format: 'docx' | 'pdf', ageMs: number) {
      const filePath = await persistResumeArtifact(tempDir, id, format, Buffer.from(id));
      const time = new Date(now - ageMs);
      await fs.utimes(filePath, time, time);
      return filePath;
    }

    it('moves only old, unreferenced files named like an export to the trash', async () => {
      const kept = await writeAged(keptId, 'pdf', 2 * DAY);
      const orphan = await writeAged(orphanId, 'docx', 2 * DAY);
      const fresh = await writeAged(freshId, 'pdf', 60 * 1000);
      await fs.writeFile(path.join(tempDir, 'notes.txt'), 'mine');

      // Stored paths from another folder still protect a file with the same name.
      const result = await sweepOrphanArtifacts(
        tempDir,
        [path.join('/elsewhere', path.basename(kept)), null],
        { hasApplications: true, now }
      );
      const trashed = path.join(tempDir, '.trash', path.basename(orphan));
      expect(result).toEqual({ trashed: [trashed], purged: [] });
      expect((await fs.readdir(tempDir)).sort()).toEqual(
        ['.trash', path.basename(fresh), path.basename(kept), 'notes.txt'].sort()
      );
      expect(await fs.readFile(trashed, 'utf8')).toBe(orphanId);

      // The trashed file is purged once it has sat in the trash past the retention period.
      expect(
        await sweepOrphanArtifacts(tempDir, [kept], { hasApplications: true, now: now + 29 * DAY })
      ).toMatchObject({ purged: [] });
      expect(
        await sweepOrphanArtifacts(tempDir, [kept], { hasApplications: true, now: now + 31 * DAY })
      ).toMatchObject({ purged: [trashed] });
      await expect(fs.access(trashed)).rejects.toThrow();

      expect(
        await sweepOrphanArtifacts(path.join(tempDir, 'missing'), [], { hasApplications: true })
      ).toEqual({ trashed: [], purged: [] });
    });

    it('leaves every file in place when no application exists but exports do', async () => {
      const orphan = await writeAged(orphanId, 'docx', 10 * DAY);
      const result = await sweepOrphanArtifacts(tempDir, [], { hasApplications: false, now });
      expect(result).toEqual({ trashed: [], purged: [], skipped: 'no-applications' });
      await expect(fs.access(orphan)).resolves.toBeUndefined();
    });
  });

  it('parses stored JSON leniently', () => {
    expect(parseJsonOrNull('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonOrNull('{')).toBeNull();
    expect(parseJsonOrNull(null)).toBeNull();
    expect(safeParseStringArray('[1,"b"]')).toEqual(['1', 'b']);
    expect(safeParseStringArray('{"a":1}')).toEqual([]);
    expect(safeParseStringArray('')).toEqual([]);
  });

  it('runs operations on one key in order and other keys in parallel', async () => {
    const mutex = new KeyedMutex();
    const order: string[] = [];
    let releaseFirst!: () => void;
    const first = mutex.run('a', async () => {
      order.push('a1 start');
      await new Promise<void>((resolve) => (releaseFirst = resolve));
      order.push('a1 end');
      throw new Error('falhou');
    });
    const second = mutex.run('a', async () => order.push('a2'));
    await mutex.run('b', async () => order.push('b'));
    expect(order).toEqual(['a1 start', 'b']);
    expect(mutex.isLocked('a')).toBe(true);
    releaseFirst();
    await expect(first).rejects.toThrow('falhou');
    await second;
    expect(order).toEqual(['a1 start', 'b', 'a1 end', 'a2']);
    expect(mutex.isLocked('a')).toBe(false);
  });

  it('throws HttpError with statusCode and flattened details on invalid body', () => {
    const schema = z.object({ name: z.string().min(2) });
    expect(() => parseBodyOrThrow(schema, { name: '' }, 'Payload inválido')).toThrowError(
      HttpError
    );

    try {
      parseBodyOrThrow(schema, { name: '' }, 'Payload inválido');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      const httpErr = err as HttpError;
      expect(httpErr.statusCode).toBe(400);
      expect(httpErr.message).toBe('Payload inválido');
      expect(httpErr.details).toBeDefined();
    }
  });
});
