import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { inject, vi } from 'vitest';
import type {
  ApplicationDetail,
  FullProfile,
  ImproveBulletsInput,
  ModelChoice,
  TailoringPlan
} from '@vitfolio/shared';
import { buildApp, type BuildAppOptions } from '../app.js';
import type { AppConfig, AuthConfig } from '../config.js';
import { createDatabase, type AppDatabase, type DatabaseHandle } from '../db/client.js';
import { withTransaction } from '../db/transaction.js';
import { fakeImportedProfile } from '../dev/fake-profile-import.js';
import { CodeInbox, signIn, type ApiClient } from '../dev/sign-in.js';
import { grantAccess, updateAccess } from '../repositories/access-repository.js';
import { ApplicationService } from '../services/application-service.js';
import type { PdfExporter } from '../services/documents/pdf-export.js';
import {
  groundImportedProfile,
  importedProfileSchema,
  type AiClient,
  type ChatEditContext,
  type ChatTurnContext
} from '../services/ai/index.js';
import { buildPlan, FIXED_TIMESTAMP } from './fixtures.js';

const TEMPLATE_CLONE_LOCK_KEY = 728391042;

export interface ProvisionedTestDatabase {
  url: string;
  drop: () => Promise<void>;
}

export interface TestDatabaseHandle extends DatabaseHandle {
  url: string;
  /** An invited admin whose data the test works with. */
  userId: string;
}

export const TEST_ADMIN_EMAIL = 'marina@exemplo.com';
const TEST_USER_ID = 'user-marina';
export const TEST_APP_URL = 'http://localhost:5173';

async function insertTestUser(db: AppDatabase): Promise<void> {
  const access = await grantAccess(db, TEST_ADMIN_EMAIL, 'admin');
  await updateAccess(db, access.id, { limit: { kind: 'none' } });
  await db.user.create({
    data: { id: TEST_USER_ID, email: TEST_ADMIN_EMAIL, name: '', emailVerified: true }
  });
}

/** A configuration no test needs to reach a real provider with. */
export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    port: 0,
    host: '127.0.0.1',
    databaseUrl: '',
    artifactsDir: path.join(os.tmpdir(), 'vitfolio-test'),
    auth: {
      appUrl: TEST_APP_URL,
      secret: 'a-secret-used-only-by-the-tests-of-the-api',
      adminEmail: TEST_ADMIN_EMAIL,
      google: null,
      smtp: null,
      trustedProxies: []
    },
    deepseekApiKey: 'sk-env-test',
    deepseekBaseUrl: 'https://api.deepseek.com',
    openaiApiKey: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    deepseekDefaultModel: 'deepseek-flash',
    deepseekDefaultReasoning: 'off',
    ...overrides
  };
}

function databaseUrlFor(adminUrl: string, database: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

/**
 * Clones the pre-migrated template database into a fresh isolated Postgres database
 * for a single test. Serializes `CREATE DATABASE ... TEMPLATE` across parallel Vitest
 * workers with a Postgres session advisory lock so concurrent clones never hit error 55006.
 */
export async function provisionTestDatabaseUrl(): Promise<ProvisionedTestDatabase> {
  const { adminUrl, templateDb } = inject('testDbConfig');
  const dbName = `test_${crypto.randomUUID().replace(/-/g, '')}`;

  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await admin.query('SELECT pg_advisory_lock($1)', [TEMPLATE_CLONE_LOCK_KEY]);
    try {
      await admin.query(`CREATE DATABASE "${dbName}" TEMPLATE "${templateDb}"`);
    } finally {
      await admin.query('SELECT pg_advisory_unlock($1)', [TEMPLATE_CLONE_LOCK_KEY]).catch(() => {});
    }
  } finally {
    await admin.end().catch(() => {});
  }

  let dropped = false;
  const drop = async (): Promise<void> => {
    if (dropped) return;
    dropped = true;
    const dropAdmin = new pg.Client({ connectionString: adminUrl });
    await dropAdmin.connect();
    try {
      await dropAdmin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    } finally {
      await dropAdmin.end().catch(() => {});
    }
  };

  return { url: databaseUrlFor(adminUrl, dbName), drop };
}

/**
 * Provisions an isolated test database and connects a Prisma `DatabaseHandle` to it.
 * Calling `close()` disconnects Prisma/pg first and then drops the ephemeral database.
 */
export async function createTestDatabase(): Promise<TestDatabaseHandle> {
  const provisioned = await provisionTestDatabaseUrl();
  let handle: DatabaseHandle;
  try {
    handle = await createDatabase(provisioned.url);
    await insertTestUser(handle.db);
  } catch (err) {
    await provisioned.drop().catch(() => undefined);
    throw err;
  }

  let closed = false;
  return {
    db: handle.db,
    url: provisioned.url,
    userId: TEST_USER_ID,
    close: async () => {
      if (closed) return;
      closed = true;
      try {
        await handle.close();
      } finally {
        await provisioned.drop();
      }
    }
  };
}

export interface TestAppContext {
  /** The API as the signed-in admin whose id is `userId`. */
  app: ApiClient;
  userId: string;
  /** The server itself; requests sent straight to it have no session. */
  server: FastifyInstance;
  inbox: CodeInbox;
  /** Invites a member and signs them in. */
  signInAs: (email: string) => Promise<ApiClient>;
  db: AppDatabase;
  dbHandle: DatabaseHandle;
  config: AppConfig;
  tempArtifactsDir: string;
  pdfExporter: PdfExporter;
  ai: AiClient;
  /** The steps the chat runs, for tests that need one of them alone. */
  applications: ApplicationService;
  cleanup: () => Promise<void>;
}

export async function createTestApp(
  options: { auth?: Partial<AuthConfig>; logger?: BuildAppOptions['logger'] } = {}
): Promise<TestAppContext> {
  const tempArtifactsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vitfolio-test-'));
  let provisioned: ProvisionedTestDatabase | undefined;
  let dbHandle: DatabaseHandle | undefined;
  let app: FastifyInstance | undefined;

  try {
    provisioned = await provisionTestDatabaseUrl();
    const base = testConfig({ databaseUrl: provisioned.url, artifactsDir: tempArtifactsDir });
    const config: AppConfig = { ...base, auth: { ...base.auth, ...options.auth } };

    const ai: AiClient = {
      importProfile: vi.fn(async (cvText: string) =>
        groundImportedProfile(importedProfileSchema.parse(fakeImportedProfile(cvText)), cvText)
      ),
      analyzeJob: vi.fn(async () => ({
        title: 'Engenheiro Full-Stack',
        company: 'Empresa Teste',
        location: 'Remoto',
        seniority: 'Sênior',
        summary: 'Desenvolvimento em TypeScript, Node.js e Docker.',
        mustHaveRequirements: [{ text: 'TypeScript' }, { text: 'Node.js' }],
        niceToHaveRequirements: [{ text: 'Docker' }],
        eligibility: [],
        keywords: ['TypeScript', 'Node.js', 'Docker'],
        technologies: ['TypeScript', 'Node.js', 'Docker'],
        responsibilities: ['Criar APIs e interfaces']
      })),
      assessFit: vi.fn(async (profile: FullProfile) => ({
        matchScore: 83,
        strategySummary: 'Destacar TypeScript e Node.js.',
        assessedAt: FIXED_TIMESTAMP,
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
      askEvidenceQuestions: vi.fn(async (profile: FullProfile) => [
        {
          id: 'question-1',
          requirementId: 'requirement-2',
          question: 'Você usou Docker em alguma das suas experiências? Em qual?',
          why: 'A vaga pede Docker e o perfil não mostra onde você o usou.',
          answer: ''
        },
        {
          id: 'question-2',
          requirementId: 'requirement-1',
          recordId: profile.experiences[0]?.id,
          bulletId: profile.experiences[0]?.bullets[0]?.id,
          question: 'Quantos usuários as APIs atendiam?',
          why: 'Escala torna a experiência mais concreta.',
          answer: ''
        }
      ]),
      polishEvidenceAnswer: vi.fn(
        async (profile: FullProfile, _job: unknown, question: { recordId?: string }) => ({
          kind: 'bullet' as const,
          text: 'Conteinerizou a API com Docker para padronizar o deploy.',
          recordId: question.recordId ?? profile.experiences[0]?.id,
          note: 'Virou bullet na experiência citada.',
          createdAt: FIXED_TIMESTAMP
        })
      ),
      improveBullets: vi.fn(async ({ record }: ImproveBulletsInput) => ({
        suggestions: record.bullets.slice(0, 1).map(({ key }) => ({
          bulletKey: key,
          text: 'Construiu APIs com alta disponibilidade.',
          reason: 'Começa pela ação.'
        })),
        questions: [{ question: 'Quem usava as APIs?', why: 'Mostra o alcance.' }]
      })),
      proposeTailoring: vi.fn(
        async ({ profile }: { profile: FullProfile }): Promise<TailoringPlan> =>
          buildPlan({
            matchScore: 91,
            strengths: ['Experiência sólida em TypeScript e Node.js'],
            strategySummary: 'Focar nos resultados de performance e Docker.',
            summary: {
              included: true,
              original: profile.basics.summary,
              proposed: 'Engenheira Full-Stack focada em TypeScript, Node.js e Docker.',
              reason: 'Alinhado à vaga',
              decision: 'approved',
              finalText: 'Engenheira Full-Stack focada em TypeScript, Node.js e Docker.'
            },
            experiences: profile.experiences.map((exp) => ({
              id: exp.id,
              company: exp.company,
              role: exp.role,
              period: `${exp.startDate} – ${exp.isCurrent ? 'Atual' : exp.endDate}`,
              included: true,
              reason: 'Experiência relevante',
              bullets: exp.bullets.map((b) => ({
                id: b.id,
                original: b.content,
                proposed: `${b.content} (adaptado)`,
                reason: 'Destaque ATS',
                included: true,
                decision: 'approved' as const,
                finalText: `${b.content} (adaptado)`
              }))
            })),
            projects: profile.projects.map((proj) => ({
              id: proj.id,
              name: proj.name,
              techStack: proj.techStack,
              period: `${proj.startDate} – ${proj.isCurrent ? 'Atual' : proj.endDate}`,
              included: true,
              reason: 'Projeto relevante',
              bullets: proj.bullets.map((b) => ({
                id: b.id,
                original: b.content,
                proposed: `${b.content} (adaptado)`,
                reason: 'Destaque projeto',
                included: true,
                decision: 'approved' as const,
                finalText: `${b.content} (adaptado)`
              }))
            })),
            skillCategories: profile.skillCategories.map((c) => ({
              id: c.id,
              name: c.name,
              originalSkills: c.skills,
              proposedSkills: c.skills,
              finalSkills: c.skills,
              included: true,
              reason: 'Relevante'
            })),
            selectedEducationIds: profile.educations.map((e) => e.id),
            selectedCertificationIds: profile.certifications.map((c) => c.id),
            selectedLanguageIds: profile.languages.map((l) => l.id)
          })
      ),
      // Edits shorten the summary; any other request is answered without a change.
      chatEdit: vi.fn(async ({ plan, message, questions }: ChatEditContext) => {
        const answers = questions
          .filter(() => /docker/i.test(message))
          .slice(0, 1)
          .map(({ id }) => ({ questionId: id, answer: message }));
        const text = 'Resumo encurtado.';
        return /encurt|respostas/i.test(message)
          ? {
              action: 'edit' as const,
              reply: 'Encurtei o resumo.',
              plan: { ...plan, summary: { ...plan.summary, proposed: text, finalText: text } },
              rejections: [],
              answers,
              focus: {}
            }
          : {
              action: 'answer' as const,
              reply: 'Falta evidência no perfil.',
              rejections: [],
              answers,
              focus: {}
            };
      }),
      // A change asked as a question comes back as a suggestion.
      chatQuestion: vi.fn(async ({ plan, message }: ChatTurnContext) => ({
        reply: 'Resposta da IA.',
        ...(plan && /encurt/i.test(message) ? { suggestedEdit: 'Encurte o resumo.' } : {})
      }))
    };

    const pdfExporter: PdfExporter = vi.fn(async () => ({
      buffer: Buffer.from('%PDF-1.4 test'),
      pageCount: 2
    }));

    dbHandle = await createDatabase(provisioned.url);
    const { db } = dbHandle;
    await insertTestUser(db);
    const inbox = new CodeInbox();
    ({ app } = await buildApp({
      config,
      dbHandle,
      ai,
      pdfExporter,
      email: inbox,
      logger: options.logger
    }));
    await app.ready();
    const server = app;
    const signInAs = async (email: string): Promise<ApiClient> => {
      await grantAccess(db, email, 'member');
      return await signIn(server, inbox, { email, appUrl: config.auth.appUrl });
    };
    const admin = await signIn(server, inbox, {
      email: TEST_ADMIN_EMAIL,
      appUrl: config.auth.appUrl
    });

    const applications = new ApplicationService({
      db,
      userId: TEST_USER_ID,
      config,
      ai,
      pdfExporter
    });

    const builtApp = app;
    const activeProvisioned = provisioned;
    let cleaned = false;
    const cleanup = async (): Promise<void> => {
      if (cleaned) return;
      cleaned = true;
      try {
        await builtApp.close();
      } finally {
        await activeProvisioned.drop().catch(() => undefined);
        await fs.rm(tempArtifactsDir, { recursive: true, force: true }).catch(() => undefined);
      }
    };

    return {
      app: admin,
      userId: TEST_USER_ID,
      server,
      inbox,
      signInAs,
      db,
      dbHandle,
      config,
      tempArtifactsDir,
      pdfExporter,
      ai,
      applications,
      cleanup
    };
  } catch (err) {
    if (app) {
      await app.close().catch(() => undefined);
    } else if (dbHandle) {
      await dbHandle.close().catch(() => undefined);
    }
    await provisioned?.drop().catch(() => undefined);
    await fs.rm(tempArtifactsDir, { recursive: true, force: true }).catch(() => undefined);
    throw err;
  }
}

/** Every `METHOD /path` the server answers, read from its router, so no new one is missed. */
export function routesOf(server: FastifyInstance): string[] {
  const parents: string[] = [];
  return server
    .printRoutes({ commonPrefix: false })
    .split('\n')
    .flatMap((line) => {
      const match = /^(?<indent>[│ ]*)[├└]── (?<path>\S*) \((?<methods>[A-Z, ]+)\)/.exec(line);
      if (!match?.groups) {
        if (line.trim()) throw new Error(`Unreadable route: ${line}`);
        return [];
      }
      const { indent, path: part, methods } = match.groups as Record<string, string>;
      const depth = indent!.length / 4;
      // The router leaves out the prefix of the only wildcard.
      const route = part === '*' ? '/api/auth/*' : `${depth ? parents[depth - 1] : ''}${part}`;
      parents[depth] = route;
      return methods!
        .split(', ')
        .filter((method) => method !== 'HEAD')
        .map((method) => `${method} ${route}`);
    });
}

/**
 * Runs requests that all need one row at the same moment. `lock` takes the row in another
 * transaction, which lets go only when every request is waiting for it, so they always
 * collide instead of happening to finish one after the other.
 */
export async function collide<T>(
  db: AppDatabase,
  lock: () => Promise<unknown>,
  requests: Array<() => Promise<T>>
): Promise<T[]> {
  // Taken before the transaction starts, so neither the requests nor the check join it.
  const outside = AsyncLocalStorage.snapshot();
  let running!: Promise<T[]>;
  await withTransaction(db, async () => {
    await lock();
    running = outside(() => Promise.all(requests.map((request) => request())));
    running.catch(() => {});
    await vi.waitFor(async () => {
      const [waiting] = await outside(
        () => db.$queryRaw<{ count: number }[]>`
          SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
        `
      );
      if (waiting!.count < requests.length) throw new Error('Not every request is waiting yet');
    }, 5_000);
  });
  return await running;
}

/** The id at the end of an `/api/applications/:id` path. */
export const idOf = (path: string): string => path.split('/').at(-1)!;

/** Stores a first draft without the chat, as applications from before it have. */
export async function propose(
  applications: ApplicationService,
  id: string,
  input: Partial<ModelChoice> = {}
): Promise<ApplicationDetail> {
  return applications.saveProposal(id, await applications.draftProposal(id, input));
}

export async function populateTestProfile(app: ApiClient): Promise<FullProfile> {
  await app.inject({
    method: 'PUT',
    url: '/api/profile',
    payload: {
      fullName: 'Marina Oliveira',
      headline: 'Engenheira de Software Full-Stack',
      email: 'marina@exemplo.com',
      phone: '+55 (11) 98765-4321',
      location: 'São Paulo, SP',
      linkedinUrl: 'https://linkedin.com/in/marina-oliveira-dev',
      githubUrl: 'https://github.com/marinaoliveira',
      portfolioUrl: 'https://marina.dev',
      summary: 'Engenheira de Software Full-Stack com foco em TypeScript, Node.js e Docker.'
    }
  });

  await app.inject({
    method: 'POST',
    url: '/api/profile/experiences',
    payload: {
      company: 'Acme Tech',
      role: 'Engenheira Full-Stack',
      location: 'São Paulo, SP',
      startDate: 'Jan 2022',
      endDate: '',
      isCurrent: true,
      bullets: [{ content: 'Construiu APIs em TypeScript e Node.js com alta disponibilidade.' }]
    }
  });

  await app.inject({
    method: 'POST',
    url: '/api/profile/projects',
    payload: {
      name: 'Vitfolio',
      roleOrContext: 'Autora',
      url: 'https://vitfolio.example.com',
      repoUrl: 'https://github.com/marinaoliveira/vitfolio',
      techStack: ['TypeScript', 'Node.js', 'Docker'],
      startDate: 'Jan 2024',
      endDate: '',
      isCurrent: true,
      bullets: [{ content: 'Desenvolveu plataforma de adaptação de currículos em LaTeX.' }]
    }
  });

  await app.inject({
    method: 'POST',
    url: '/api/profile/educations',
    payload: {
      institution: 'USP',
      degree: 'Bacharelado',
      fieldOfStudy: 'Ciência da Computação',
      location: 'São Paulo, SP',
      startDate: '2016',
      endDate: '2020'
    }
  });

  await app.inject({
    method: 'POST',
    url: '/api/profile/skills',
    payload: {
      name: 'Linguagens e Backend',
      skills: ['TypeScript', 'Node.js', 'Docker']
    }
  });

  await app.inject({
    method: 'POST',
    url: '/api/profile/certifications',
    payload: {
      name: 'AWS Certified Developer',
      issuer: 'AWS',
      issueDate: '2023',
      credentialUrl: ''
    }
  });

  const res = await app.inject({
    method: 'POST',
    url: '/api/profile/languages',
    payload: {
      name: 'Inglês',
      proficiency: 'Avançado'
    }
  });

  return res.json() as FullProfile;
}
