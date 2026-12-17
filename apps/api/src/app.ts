import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { loadConfig, type AppConfig } from './config.js';
import { createDatabase, type DatabaseHandle } from './db/client.js';
import { getEffectiveApiKey } from './repositories/settings-repository.js';
import { DeepSeekService, type DeepSeekClientInterface } from './services/ai/index.js';
import type { PdfExporter } from './services/documents/pdf-export.js';
import { ApplicationService } from './services/application-service.js';
import { ChatService } from './services/chat-service.js';
import { ChatTurns } from './services/chat-turns.js';
import { JobScraperService } from './services/scraper/index.js';
import { registerApplicationRoutes } from './routes/applications.js';
import { registerChatRoutes } from './routes/chat.js';
import { registerProfileRoutes } from './routes/profile.js';
import { registerSettingsRoutes } from './routes/settings.js';
import { registerInstructionSkillRoutes } from './routes/instruction-skills.js';

const ALLOWED_ORIGIN_PATTERNS = [
  /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i,
  /^(?:chrome|moz)-extension:\/\/[a-z0-9-]+$/i
];

function isAllowedCorsOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  return ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
}

export interface BuildAppOptions {
  config?: AppConfig;
  dbHandle?: DatabaseHandle;
  scraper?: JobScraperService;
  deepseek?: DeepSeekClientInterface;
  pdfExporter?: PdfExporter;
  logger?: boolean;
}

export interface BuiltApp {
  app: FastifyInstance;
  config: AppConfig;
  dbHandle: DatabaseHandle;
}

export function buildApp(options: BuildAppOptions = {}): BuiltApp {
  const config = options.config ?? loadConfig();
  const dbHandle = options.dbHandle ?? createDatabase(config.databasePath);
  const scraper = options.scraper ?? new JobScraperService();
  const deepseek =
    options.deepseek ??
    new DeepSeekService({
      getApiKey: (provider) => getEffectiveApiKey(dbHandle.db, config, provider),
      baseUrls: { deepseek: config.deepseekBaseUrl, openai: config.openaiBaseUrl },
      logUsage: (usage) => app.log.info({ ai: usage }, 'AI call')
    });

  const applicationService = new ApplicationService({
    db: dbHandle.db,
    config,
    scraper,
    deepseek,
    pdfExporter: options.pdfExporter
  });

  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 4 * 1024 * 1024
  });

  const chatService = new ChatService({
    db: dbHandle.db,
    deepseek,
    applications: applicationService,
    logError: (err) => app.log.error({ err }, 'Chat step failed')
  });

  const chatTurns = new ChatTurns();

  app.register(cors, {
    origin: (origin, cb) => {
      cb(null, isAllowedCorsOrigin(origin));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  });

  app.setErrorHandler((err, _request, reply) => {
    const errObj = err as {
      statusCode?: number;
      code?: string;
      details?: unknown;
      message?: string;
    };
    const statusCode = typeof errObj?.statusCode === 'number' ? errObj.statusCode : 500;
    const code = errObj?.code;
    const details = errObj?.details;
    const message =
      err instanceof Error ? err.message : errObj?.message || 'Erro interno no servidor';
    reply.code(statusCode).send({
      error: message,
      ...(code ? { code } : {}),
      ...(details !== undefined ? { details } : {})
    });
  });

  registerProfileRoutes(app, dbHandle.db);
  registerSettingsRoutes(app, dbHandle.db, config);
  registerInstructionSkillRoutes(app, dbHandle.db);
  registerApplicationRoutes(app, applicationService);
  registerChatRoutes(app, chatService, chatTurns);

  // Before waiting for open connections, which a running turn would hold.
  app.addHook('preClose', () => chatTurns.shutdown());
  app.addHook('onClose', async () => {
    dbHandle.close();
  });

  return { app, config, dbHandle };
}
