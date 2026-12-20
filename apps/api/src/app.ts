import path from 'node:path';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import type { ApiErrorBody } from '@contrate-me/shared';
import { DEFAULT_AI_USAGE_RETENTION_MONTHS, loadConfig, type AppConfig } from './config.js';
import { createDatabase, type DatabaseHandle } from './db/client.js';
import { HttpError } from './lib/http-error.js';
import { toUserError } from './lib/user-error.js';
import { getEffectiveApiKey } from './repositories/settings-repository.js';
import { AiService, type AiClient } from './services/ai/index.js';
import { getAiContext } from './services/ai/ai-context.js';
import { AiBudgetGuard } from './services/ai/budget-guard.js';
import { AiUsageRecorder } from './services/ai-usage-recorder.js';
import { createPdfExporter, type PdfExporter } from './services/documents/pdf-export.js';
import { ApplicationService } from './services/application-service.js';
import { InstructionSkillService } from './services/instruction-skill-service.js';
import { ProfileService } from './services/profile-service.js';
import { SettingsService } from './services/settings-service.js';
import { UsageService } from './services/usage-service.js';
import { ChatService } from './services/chat/chat-service.js';
import { ChatTurns } from './services/chat/chat-turns.js';
import { JobScraperService } from './services/scraper/index.js';
import { registerApplicationRoutes } from './routes/applications.js';
import { registerChatRoutes } from './routes/chat.js';
import { registerProfileRoutes } from './routes/profile.js';
import { registerSettingsRoutes } from './routes/settings.js';
import { registerInstructionSkillRoutes } from './routes/instruction-skills.js';
import { registerUsageRoutes } from './routes/usage.js';

const ALLOWED_ORIGIN_PATTERNS = [
  /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i,
  /^(?:chrome|moz)-extension:\/\/[a-z0-9-]+$/i
];

function isAllowedCorsOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  return ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
}

/** Messages for the client errors Fastify raises itself, such as an unreadable JSON body. */
const CLIENT_ERROR_MESSAGES: Record<number, string> = {
  413: 'O conteúdo enviado é grande demais.',
  415: 'Formato de conteúdo não suportado.'
};

/**
 * The `{ error, code?, details? }` body every failure answers with. Messages written for
 * the user (`HttpError`) pass through; anything else gets a generic pt-BR message, so
 * internal details stay in the log.
 */
function toErrorBody(err: unknown, statusCode: number): ApiErrorBody {
  if (err instanceof HttpError) {
    return {
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details !== undefined ? { details: err.details } : {})
    };
  }
  const code = (err as Partial<FastifyError> | null)?.code;
  if (statusCode >= 500) {
    return { error: toUserError(err).message };
  }
  return {
    error: CLIENT_ERROR_MESSAGES[statusCode] ?? 'Requisição inválida.',
    ...(typeof code === 'string' ? { code } : {})
  };
}

export interface BuildAppOptions {
  config?: AppConfig;
  dbHandle?: DatabaseHandle;
  scraper?: JobScraperService;
  /** Defaults to the real providers (`AiService`). */
  ai?: AiClient;
  /** Defaults to LibreOffice with one reused profile next to the artifacts folder. */
  pdfExporter?: PdfExporter;
  logger?: boolean;
}

export interface BuiltApp {
  app: FastifyInstance;
  config: AppConfig;
  dbHandle: DatabaseHandle;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<BuiltApp> {
  const config = options.config ?? loadConfig();
  const dbHandle = options.dbHandle ?? (await createDatabase(config.databaseUrl));
  const scraper = options.scraper ?? new JobScraperService();
  const usageRecorder = new AiUsageRecorder({
    db: dbHandle.db,
    logWarn: (err, msg) => app.log.warn({ err }, msg)
  });
  const budgetGuard = new AiBudgetGuard({
    db: dbHandle.db,
    onWarning: (status) => getAiContext().onBudgetWarning?.(status)
  });
  const ai =
    options.ai ??
    new AiService({
      getApiKey: (provider) => getEffectiveApiKey(dbHandle.db, config, provider),
      baseUrls: { deepseek: config.deepseekBaseUrl, openai: config.openaiBaseUrl },
      logUsage: (usage) => {
        app.log.info({ ai: usage }, 'AI call');
        usageRecorder.record(usage);
      },
      requestPolicy: config.aiRequestPolicy,
      checkBudget: () => budgetGuard.check()
    });

  const pdfExporter =
    options.pdfExporter ??
    createPdfExporter({
      profileDir: path.join(path.dirname(config.artifactsDir), '.soffice-profile')
    });

  const applicationService = new ApplicationService({
    db: dbHandle.db,
    config,
    scraper,
    ai,
    pdfExporter
  });
  const profileService = new ProfileService(dbHandle.db);
  const settingsService = new SettingsService({
    db: dbHandle.db,
    config,
    onBudgetChanged: () => budgetGuard.invalidate()
  });
  const usageService = new UsageService(dbHandle.db);
  const instructionSkillService = new InstructionSkillService(dbHandle.db);

  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 4 * 1024 * 1024
  });

  const chatService = new ChatService({
    db: dbHandle.db,
    ai,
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

  app.setErrorHandler((err, request, reply) => {
    const status = (err as { statusCode?: unknown } | null)?.statusCode;
    const statusCode = typeof status === 'number' && status >= 400 && status < 600 ? status : 500;
    if (statusCode >= 500) {
      request.log.error({ err }, 'Request failed');
    }
    reply.code(statusCode).send(toErrorBody(err, statusCode));
  });

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      error: `Rota não encontrada: ${request.method} ${request.url}`,
      code: 'ROUTE_NOT_FOUND'
    } satisfies ApiErrorBody);
  });

  // Files a crash left without an application; nothing generates while the app starts.
  app.addHook('onReady', async () => {
    try {
      const { trashed, purged, skipped } = await applicationService.sweepOrphanArtifacts();
      if (skipped === 'no-applications') {
        app.log.warn(
          { artifactsDir: config.artifactsDir },
          'Skipped the generated files sweep: the folder has exports but the database has no applications'
        );
      }
      if (trashed.length > 0) {
        app.log.info({ trashed }, 'Moved generated files no application uses to the trash folder');
      }
      if (purged.length > 0) {
        app.log.info({ purged }, 'Deleted trashed generated files past their retention period');
      }
    } catch (err) {
      app.log.warn({ err }, 'Could not sweep the generated files folder');
    }
    try {
      const retentionMonths = config.aiUsageRetentionMonths ?? DEFAULT_AI_USAGE_RETENTION_MONTHS;
      const purgedCalls = await usageService.purgeOlderThanMonths(retentionMonths);
      if (purgedCalls > 0) {
        app.log.info(
          { purgedCalls, retentionMonths },
          'Deleted AI usage records past their retention period'
        );
      }
    } catch (err) {
      app.log.warn({ err }, 'Could not purge expired AI usage records');
    }
  });

  registerProfileRoutes(app, profileService);
  registerSettingsRoutes(app, settingsService);
  registerUsageRoutes(app, usageService);
  registerInstructionSkillRoutes(app, instructionSkillService);
  registerApplicationRoutes(app, applicationService);
  registerChatRoutes(app, chatService, chatTurns);

  // Before waiting for open connections, which a running turn would hold.
  app.addHook('preClose', () => chatTurns.shutdown());
  app.addHook('onClose', async () => {
    await usageRecorder.flush();
    await dbHandle.close();
  });

  return { app, config, dbHandle };
}
