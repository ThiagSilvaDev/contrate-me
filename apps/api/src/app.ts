import path from 'node:path';
import Fastify, {
  LogController,
  type FastifyError,
  type FastifyInstance,
  type FastifyServerOptions
} from 'fastify';
import type { ApiErrorBody } from '@vitfolio/shared';
import { DEFAULT_AI_USAGE_RETENTION_MONTHS, loadConfig, type AppConfig } from './config.js';
import { createDatabase, type DatabaseHandle } from './db/client.js';
import { HttpError } from './lib/http-error.js';
import { KeyedMutex } from './lib/keyed-mutex.js';
import { StartupError } from './lib/startup-error.js';
import { toUserError } from './lib/user-error.js';
import { logRequests } from './logging.js';
import { ensureAdmin, hasActiveAdmin } from './repositories/access-repository.js';
import { getConfiguredApiKey } from './repositories/settings-repository.js';
import { AiService, type AiClient } from './services/ai/index.js';
import { getAiContext } from './services/ai/ai-context.js';
import { AiBudgetGuard } from './services/ai/budget-guard.js';
import { requestSignal } from './services/ai/request-signal.js';
import { AiUsageRecorder } from './services/ai-usage-recorder.js';
import { createPdfExporter, type PdfExporter } from './services/documents/pdf-export.js';
import { AdminService } from './services/admin-service.js';
import { ApplicationService } from './services/application-service.js';
import { sweepArtifacts } from './services/artifact-sweep.js';
import { AuthService } from './services/auth-service.js';
import type { EmailSender } from './services/email/email-sender.js';
import { createSmtpEmailSender } from './services/email/smtp-email-sender.js';
import type { ForUser } from './services/for-user.js';
import { HealthService } from './services/health-service.js';
import { InstructionSkillService } from './services/instruction-skill-service.js';
import { InviteRequestService } from './services/invite-request-service.js';
import { ProfileImportService } from './services/profile-import-service.js';
import { ProfileService } from './services/profile-service.js';
import { ProfileWritingService } from './services/profile-writing-service.js';
import { SettingsService } from './services/settings-service.js';
import { purgeUsageOlderThanMonths, UsageService } from './services/usage-service.js';
import { ChatService } from './services/chat/chat-service.js';
import { ChatTurns } from './services/chat/chat-turns.js';
import { registerAccessGuard } from './routes/access-guard.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerApplicationRoutes } from './routes/applications.js';
import { registerChatRoutes } from './routes/chat.js';
import { registerProfileRoutes } from './routes/profile.js';
import { registerProfileWritingRoutes } from './routes/profile-writing.js';
import { registerProfileImportRoutes } from './routes/profile-import.js';
import { registerSettingsRoutes } from './routes/settings.js';
import { registerInstructionSkillRoutes } from './routes/instruction-skills.js';
import { registerInviteRequestRoutes } from './routes/invite-requests.js';
import { registerUsageRoutes } from './routes/usage.js';

const CLEANING_INTERVAL_MS = 24 * 60 * 60_000;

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
  /** Defaults to SMTP; required when the configuration has no SMTP server. */
  email?: EmailSender;
  /** Defaults to the real providers (`AiService`). */
  ai?: AiClient;
  /** Defaults to LibreOffice with one reused profile next to the artifacts folder. */
  pdfExporter?: PdfExporter;
  /** Off by default. Production uses `privateLogger`, which leaves personal content out. */
  logger?: FastifyServerOptions['logger'];
}

export interface BuiltApp {
  app: FastifyInstance;
  config: AppConfig;
  dbHandle: DatabaseHandle;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<BuiltApp> {
  const config = options.config ?? loadConfig();
  const emailSender =
    options.email ?? (config.auth.smtp ? createSmtpEmailSender(config.auth.smtp) : null);
  if (!emailSender) {
    throw new StartupError('Email is not configured: set SMTP_URL and EMAIL_FROM.');
  }
  const dbHandle = options.dbHandle ?? (await createDatabase(config.databaseUrl));
  try {
    if (config.auth.adminEmail) await ensureAdmin(dbHandle.db, config.auth.adminEmail);
    if (!(await hasActiveAdmin(dbHandle.db))) {
      throw new StartupError('No admin yet: set ADMIN_EMAIL to the email of the first one.');
    }
  } catch (err) {
    // A handle that came from outside is closed by whoever opened it.
    if (!options.dbHandle) await dbHandle.close();
    throw err;
  }
  const usageRecorder = new AiUsageRecorder({
    db: dbHandle.db,
    logWarn: (err, msg) => app.log.warn({ err }, msg)
  });
  const budgetGuard = new AiBudgetGuard({
    db: dbHandle.db,
    settleSpend: () => usageRecorder.flush(),
    onWarning: (status) => getAiContext().onBudgetWarning?.(status)
  });
  const ai =
    options.ai ??
    new AiService({
      getApiKey: (provider) => getConfiguredApiKey(config, provider),
      baseUrls: { deepseek: config.deepseekBaseUrl, openai: config.openaiBaseUrl },
      logUsage: (usage) => {
        app.log.info({ ai: usage }, 'AI call');
        usageRecorder.record(usage);
      },
      requestPolicy: config.aiRequestPolicy,
      checkBudget: () => budgetGuard.check(getAiContext().userId),
      runStep: (step) => budgetGuard.runStep(getAiContext().userId, step, requestSignal.getStore())
    });

  const convertToPdf =
    options.pdfExporter ??
    createPdfExporter({
      profileDir: path.join(path.dirname(config.artifactsDir), '.soffice-profile')
    });
  // The person still gets the Word file, so nothing else would say that the PDF failed.
  const pdfExporter: PdfExporter = async (docx) => {
    try {
      return await convertToPdf(docx);
    } catch (err) {
      app.log.error({ err }, 'PDF export failed');
      throw err;
    }
  };

  // Shared by the per-user services below, which live only as long as a request.
  const artifactLocks = new KeyedMutex<string>();
  const activeChats = new Set<string>();
  const chatTurns = new ChatTurns();
  const { db } = dbHandle;

  const applicationsOf: ForUser<ApplicationService> = (userId) =>
    new ApplicationService({ db, userId, config, ai, pdfExporter, artifactLocks });
  const chatOf: ForUser<ChatService> = (userId) =>
    new ChatService({
      db,
      userId,
      ai,
      applications: applicationsOf(userId),
      active: activeChats,
      logError: (err) => app.log.error({ err }, 'Chat step failed')
    });
  const authService = new AuthService({
    db,
    config: config.auth,
    email: emailSender,
    logError: (err, message) => app.log.error({ err }, message),
    logRefusal: (message) => app.log.warn(message)
  });
  const adminService = new AdminService({
    db,
    config,
    email: emailSender,
    logError: (err, message) => app.log.error({ err }, message),
    onAccessRemoved: (userId) => chatTurns.stopAllOf(userId)
  });

  const app = Fastify({
    logger: options.logger ?? false,
    logController: new LogController({ disableRequestLogging: true }),
    // Several times the largest profile or job text. Zod describes every wrong item of a list, so
    // a body of a few megabytes would use most of the server's memory.
    bodyLimit: 512 * 1024,
    // Only these may say which client a request came from (`X-Forwarded-For`).
    trustProxy: config.auth.trustedProxies.length > 0 ? config.auth.trustedProxies : false
  });

  logRequests(app);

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
      const { trashed, purged, skipped } = await sweepArtifacts(db, config.artifactsDir);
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
  });

  const deleteExpiredRecords = async (): Promise<void> => {
    try {
      const retentionMonths = config.aiUsageRetentionMonths ?? DEFAULT_AI_USAGE_RETENTION_MONTHS;
      const purgedCalls = await purgeUsageOlderThanMonths(db, retentionMonths);
      if (purgedCalls > 0) {
        app.log.info(
          { purgedCalls, retentionMonths },
          'Deleted AI usage records past their retention period'
        );
      }
    } catch (err) {
      app.log.warn({ err }, 'Could not purge expired AI usage records');
    }
    try {
      await authService.purgeExpired();
    } catch (err) {
      app.log.warn({ err }, 'Could not delete expired sign-in records');
    }
  };
  const cleaning = setInterval(() => void deleteExpiredRecords(), CLEANING_INTERVAL_MS).unref();
  app.addHook('onReady', deleteExpiredRecords);

  registerAccessGuard(app, authService, new URL(config.auth.appUrl).origin);
  registerAuthRoutes(app, authService);
  registerAdminRoutes(app, adminService);
  registerInviteRequestRoutes(app, new InviteRequestService(db));
  registerProfileRoutes(app, (userId) => new ProfileService(db, userId));
  registerProfileWritingRoutes(
    app,
    (userId) => new ProfileWritingService({ db, config, ai, userId })
  );
  registerProfileImportRoutes(
    app,
    (userId) => new ProfileImportService({ db, config, ai, userId })
  );
  registerSettingsRoutes(
    app,
    new HealthService({ db }),
    (userId) => new SettingsService({ db, config, userId })
  );
  registerUsageRoutes(app, (userId) => new UsageService(db, userId));
  registerInstructionSkillRoutes(app, (userId) => new InstructionSkillService(db, userId));
  registerApplicationRoutes(app, applicationsOf);
  registerChatRoutes(app, chatOf, chatTurns);

  // Before waiting for open connections, which a running turn would hold.
  app.addHook('preClose', () => chatTurns.shutdown());
  app.addHook('onClose', async () => {
    clearInterval(cleaning);
    await usageRecorder.flush();
    await dbHandle.close();
  });

  return { app, config, dbHandle };
}
