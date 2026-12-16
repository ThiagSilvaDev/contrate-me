import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { FullProfile, TailoringPlan } from '@contrate-me/shared';
import { buildApp } from '../app.js';
import type { AppConfig } from '../config.js';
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
import type { DeepSeekClientInterface } from '../services/ai/index.js';
import { JobScraperService } from '../services/scraper/index.js';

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

  it('streams SSE events on generate and preserves JSON 404/400 error contracts', async () => {
    const config: AppConfig = {
      port: 0,
      host: '127.0.0.1',
      databasePath: ':memory:',
      artifactsDir: tempDir,
      deepseekApiKey: 'sk-test',
      deepseekBaseUrl: 'https://api.deepseek.com',
      openaiApiKey: '',
      openaiBaseUrl: 'https://api.openai.com/v1',
      deepseekDefaultModel: 'deepseek-flash',
      deepseekDefaultReasoning: 'off'
    };

    const deepseek: DeepSeekClientInterface = {
      analyzeJob: vi.fn(async () => ({
        title: 'Dev',
        company: 'Acme',
        location: 'Remoto',
        seniority: 'Pleno',
        summary: 'API em Node.js e TypeScript.',
        mustHaveRequirements: [{ text: 'TypeScript' }],
        niceToHaveRequirements: [],
        eligibility: [],
        keywords: ['TypeScript'],
        technologies: ['TypeScript', 'Node.js'],
        responsibilities: ['Desenvolver APIs']
      })),
      assessFit: vi.fn(async (profile: FullProfile) => ({
        matchScore: 83,
        strategySummary: 'Destacar TypeScript e Node.js.',
        assessedAt: new Date().toISOString(),
        requirements: [
          {
            id: 'requirement-1',
            text: 'TypeScript',
            priority: 'required' as const,
            status: 'supported' as const,
            evidenceIds: profile.experiences.slice(0, 1).map(({ id }) => id),
            focus: 'normal' as const,
            note: 'TypeScript na experiência atual.'
          },
          {
            id: 'requirement-2',
            text: 'Docker',
            priority: 'preferred' as const,
            status: 'missing' as const,
            evidenceIds: [],
            focus: 'normal' as const,
            note: ''
          }
        ]
      })),
      proposeTailoring: vi.fn(
        async (profile: FullProfile): Promise<TailoringPlan> => ({
          matchScore: 88,
          strengths: ['TypeScript'],
          gaps: [],
          strategySummary: 'Resumo',
          summary: {
            included: true,
            original: profile.basics.summary,
            proposed: 'Resumo adaptado',
            reason: 'Foco',
            decision: 'approved',
            finalText: 'Resumo adaptado'
          },
          experiences: [],
          projects: [],
          skillCategories: [],
          selectedEducationIds: [],
          selectedCertificationIds: [],
          selectedLanguageIds: [],
          refinementHistory: []
        })
      ),
      askEvidenceQuestions: vi.fn(async () => []),
      polishEvidenceAnswer: vi.fn(async () => ({
        kind: 'none' as const,
        text: '',
        note: '',
        createdAt: ''
      })),
      chatEdit: vi.fn(),
      chatQuestion: vi.fn(),
      refineTailoring: vi.fn(async (_p, _a, plan: TailoringPlan) => plan)
    };

    const built = buildApp({
      config,
      deepseek,
      scraper: new JobScraperService(),
      pdfExporter: async () => ({ buffer: Buffer.from('%PDF-1.4 sse'), pageCount: 1 })
    });
    await built.app.ready();

    try {
      // Validation error includes flattened details
      const invalidRes = await built.app.inject({
        method: 'POST',
        url: '/api/applications',
        payload: {}
      });
      expect(invalidRes.statusCode).toBe(400);
      expect(invalidRes.json().error).toBe('Dados inválidos');
      expect(invalidRes.json().details).toBeDefined();

      // Missing application returns JSON 404 even when Accept requests SSE
      const missingRes = await built.app.inject({
        method: 'POST',
        url: '/api/applications/missing-id/generate',
        headers: { accept: 'text/event-stream' },
        payload: {}
      });
      expect(missingRes.statusCode).toBe(404);
      expect(missingRes.json()).toEqual({ error: 'Candidatura não encontrada' });

      // Valid SSE stream emits preparing -> rendering -> compiling -> completed
      const created = await built.app.inject({
        method: 'POST',
        url: '/api/applications',
        payload: {
          rawJobText:
            'Vaga para pessoa desenvolvedora TypeScript e Node.js com foco em APIs escaláveis e testes automatizados.'
        }
      });
      const appId = created.json().id as string;
      await built.app.inject({
        method: 'POST',
        url: `/api/applications/${appId}/propose`,
        payload: {}
      });

      const sseRes = await built.app.inject({
        method: 'POST',
        url: `/api/applications/${appId}/generate`,
        headers: { accept: 'text/event-stream' },
        payload: { densityPreset: 'normal' }
      });
      expect(sseRes.statusCode).toBe(200);
      expect(sseRes.headers['content-type']).toContain('text/event-stream');

      const events = sseRes.body
        .split('\n\n')
        .filter((chunk) => chunk.startsWith('data: '))
        .map((chunk) => JSON.parse(chunk.slice('data: '.length)));
      expect(events[0].stage).toBe('preparing');
      expect(events.at(-1).stage).toBe('completed');
      expect(events.at(-1).application.status).toBe('generated');
    } finally {
      await built.app.close();
    }
  });
});
