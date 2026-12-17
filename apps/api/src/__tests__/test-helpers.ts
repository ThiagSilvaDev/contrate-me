import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { vi } from 'vitest';
import type {
  ApplicationDetail,
  FullProfile,
  ModelChoice,
  TailoringPlan
} from '@contrate-me/shared';
import { buildApp } from '../app.js';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { ApplicationService } from '../services/application-service.js';
import type { PdfExporter } from '../services/documents/pdf-export.js';
import type {
  ChatEditContext,
  ChatTurnContext,
  DeepSeekClientInterface
} from '../services/ai/index.js';
import { JobScraperService } from '../services/scraper/index.js';
import { buildPlan, FIXED_TIMESTAMP } from './fixtures.js';

export interface TestAppContext {
  app: FastifyInstance;
  db: AppDatabase;
  config: AppConfig;
  tempArtifactsDir: string;
  pdfExporter: PdfExporter;
  deepseek: DeepSeekClientInterface;
  scraper: JobScraperService;
  /** The steps the chat runs, for tests that need one of them alone. */
  applications: ApplicationService;
  cleanup: () => Promise<void>;
}

export async function createTestApp(): Promise<TestAppContext> {
  const tempArtifactsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'contrate-me-test-'));

  const config: AppConfig = {
    port: 0,
    host: '127.0.0.1',
    databasePath: ':memory:',
    artifactsDir: tempArtifactsDir,
    deepseekApiKey: 'sk-env-test',
    deepseekBaseUrl: 'https://api.deepseek.com',
    openaiApiKey: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    deepseekDefaultModel: 'deepseek-flash',
    deepseekDefaultReasoning: 'off'
  };

  const deepseek: DeepSeekClientInterface = {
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
    proposeTailoring: vi.fn(
      async (profile: FullProfile): Promise<TailoringPlan> =>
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

  const scraper = new JobScraperService();
  const pdfExporter: PdfExporter = vi.fn(async () => ({
    buffer: Buffer.from('%PDF-1.4 test'),
    pageCount: 2
  }));
  const { app, dbHandle } = buildApp({ config, deepseek, scraper, pdfExporter });
  await app.ready();
  const applications = new ApplicationService({
    db: dbHandle.db,
    config,
    scraper,
    deepseek,
    pdfExporter
  });

  const cleanup = async (): Promise<void> => {
    await app.close();
    await fs.rm(tempArtifactsDir, { recursive: true, force: true });
  };

  return {
    app,
    db: dbHandle.db,
    config,
    tempArtifactsDir,
    pdfExporter,
    deepseek,
    scraper,
    applications,
    cleanup
  };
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

export async function populateTestProfile(app: FastifyInstance): Promise<FullProfile> {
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
      name: 'Contrate-me',
      roleOrContext: 'Autora',
      url: 'https://contrate.me',
      repoUrl: 'https://github.com/marinaoliveira/contrate-me',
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
