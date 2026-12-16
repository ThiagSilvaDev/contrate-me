import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createDatabase, type DatabaseHandle } from '../db/client.js';
import { HttpError, parseBodyOrThrow } from '../lib/http-error.js';
import {
  createExperience,
  createProject,
  getFullProfile,
  updateExperience,
  updateProject
} from '../repositories/profile-repository.js';
import {
  deleteArtifact,
  persistResumeArtifact,
  readArtifact,
  sanitizeFilename
} from '../services/artifact-storage.js';
import { parseJobAnalysis } from '../repositories/application-repository.js';

describe('repositories and helpers', () => {
  let dbHandle: DatabaseHandle;
  let tempDir: string;

  beforeEach(async () => {
    dbHandle = createDatabase(':memory:');
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'contrate-me-unit-'));
  });

  afterEach(async () => {
    dbHandle.close();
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

  it('rolls back createExperience and updateExperience atomically when a bullet write fails', () => {
    expect(() =>
      createExperience(dbHandle.db, {
        company: 'Acme',
        role: 'Engineer',
        location: '',
        startDate: '2023',
        endDate: '',
        isCurrent: true,
        sortOrder: 0,
        bullets: [
          { id: 'dup-bullet', content: 'Primeiro bullet', sortOrder: 0 },
          { id: 'dup-bullet', content: 'Bullet duplicado', sortOrder: 1 }
        ]
      })
    ).toThrow();

    expect(getFullProfile(dbHandle.db).experiences).toHaveLength(0);

    const expId = createExperience(dbHandle.db, {
      company: 'Original Co',
      role: 'Dev',
      location: '',
      startDate: '2022',
      endDate: '2024',
      isCurrent: false,
      sortOrder: 0,
      bullets: [{ id: 'b-1', content: 'Bullet intacto', sortOrder: 0 }]
    });

    expect(() =>
      updateExperience(dbHandle.db, expId, {
        company: 'Corrupted Co',
        role: 'Lead',
        location: '',
        startDate: '2022',
        endDate: '2024',
        isCurrent: false,
        sortOrder: 0,
        bullets: [
          { id: 'dup-update', content: 'A', sortOrder: 0 },
          { id: 'dup-update', content: 'B', sortOrder: 1 }
        ]
      })
    ).toThrow();

    const profile = getFullProfile(dbHandle.db);
    expect(profile.experiences).toHaveLength(1);
    expect(profile.experiences[0].company).toBe('Original Co');
    expect(profile.experiences[0].bullets).toHaveLength(1);
    expect(profile.experiences[0].bullets[0].content).toBe('Bullet intacto');
  });

  it('rolls back createProject and updateProject atomically when a bullet write fails', () => {
    expect(() =>
      createProject(dbHandle.db, {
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
          { id: 'dup-proj', content: 'Bullet 1', sortOrder: 0 },
          { id: 'dup-proj', content: 'Bullet 2', sortOrder: 1 }
        ]
      })
    ).toThrow();

    expect(getFullProfile(dbHandle.db).projects).toHaveLength(0);

    const projId = createProject(dbHandle.db, {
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

    expect(() =>
      updateProject(dbHandle.db, projId, {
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
          { id: 'dup-pb', content: 'A', sortOrder: 0 },
          { id: 'dup-pb', content: 'B', sortOrder: 1 }
        ]
      })
    ).toThrow();

    const profile = getFullProfile(dbHandle.db);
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
