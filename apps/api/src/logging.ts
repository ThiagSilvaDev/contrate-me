import type { FastifyInstance, FastifyRequest, FastifyServerOptions } from 'fastify';
import { AiProviderError } from './lib/ai-errors.js';
import { StartupError } from './lib/startup-error.js';

/*
 * Production logs leave the server (docs/OBSERVABILITY.md), and résumés, profiles and
 * sign-in codes must not. An error's message may quote any of them: Prisma repeats query
 * values, V8 the JSON it could not parse, and a provider the prompt. So messages are never
 * written, only what the code itself decides: types, codes and where it failed.
 */

const WITHHELD = 'Unexpected error';
const MAX_CAUSES = 3;
const MAX_FRAMES = 15;

/** Names and codes, never sentences. */
const IDENTIFIER = /^[\w$.-]{1,60}$/;
/** A V8 stack line that ends in a file position, such as `at run (/app/dist/x.js:10:5)`. */
const STACK_FRAME = /^\s+at (?:[\w$.<>[\] ]+ \()?(?:file:\/\/|node:|\/)[^\s()]+:\d+:\d+\)?$/;

export interface LoggedError {
  type: string;
  code?: string;
  /** What kind of failure an AI provider reported, and its HTTP status. */
  kind?: string;
  status?: number;
  stack?: string;
  cause?: LoggedError;
}

const identifier = (value: unknown): string | undefined =>
  typeof value === 'string' && IDENTIFIER.test(value) ? value : undefined;

function stackFrames({ stack, message }: Error): string | undefined {
  if (typeof stack !== 'string') return undefined;
  // The stack starts with the message, which may hold lines that look like frames.
  const start = message ? stack.indexOf(message) : -1;
  const frames = (start < 0 ? stack : stack.slice(start + message.length))
    .split('\n')
    .filter((line) => STACK_FRAME.test(line))
    .slice(0, MAX_FRAMES);
  return frames.length > 0 ? frames.map((line) => line.trim()).join('\n') : undefined;
}

/** An error without its message or any other text it carries. */
export function describeError(err: unknown, causes = MAX_CAUSES): LoggedError {
  if (!(err instanceof Error)) return { type: `Non-error (${typeof err})` };
  const code = identifier((err as { code?: unknown }).code);
  const stack = stackFrames(err);
  return {
    type: identifier(err.name) ?? 'Error',
    ...(code ? { code } : {}),
    ...(err instanceof AiProviderError
      ? { kind: err.kind, ...(err.status ? { status: err.status } : {}) }
      : {}),
    ...(stack ? { stack } : {}),
    ...(err.cause !== undefined && causes > 0
      ? { cause: describeError(err.cause, causes - 1) }
      : {})
  };
}

/** The route's pattern. The address itself has record IDs and, after Google, a sign-in code. */
function routeOf(request: FastifyRequest): string {
  return request.routeOptions?.url ?? 'unknown';
}

type LoggerOptions = Exclude<FastifyServerOptions['logger'], boolean | undefined>;

/** Logger for a server whose logs are sent elsewhere. */
export function privateLogger(stream?: { write(line: string): void }): LoggerOptions {
  return {
    level: 'info',
    ...(stream ? { stream } : {}),
    formatters: { level: (label) => ({ level: label }) },
    // Fastify's type for `err` wants the message this leaves out.
    serializers: {
      err: (err: unknown) => describeError(err),
      req: (request: FastifyRequest) => ({ method: request.method, route: routeOf(request) }),
      res: (reply: { statusCode?: number }) => ({ statusCode: reply.statusCode })
    } as unknown as LoggerOptions['serializers'],
    hooks: {
      // Without a message of its own, a log line would take the error's.
      logMethod(args, method) {
        const [first, message] = args as unknown[];
        const err = first instanceof Error ? first : (first as { err?: unknown } | null)?.err;
        if (err instanceof Error && (message === undefined || message === err.message)) {
          method.apply(this, [{ err }, WITHHELD]);
          return;
        }
        method.apply(this, args);
      }
    }
  };
}

/** Writes a line like the logger's, for failures outside the server: before it exists, or in the database pool. */
export function logOutsideServer(level: 'error' | 'fatal', message: string, err: unknown): void {
  const msg = err instanceof StartupError ? err.message : message;
  console.error(JSON.stringify({ level, time: Date.now(), msg, err: describeError(err) }));
}

/** One line per finished request, in place of Fastify's two, which include the address. */
export function logRequests(app: FastifyInstance): void {
  app.addHook('onResponse', async (request, reply) => {
    const route = routeOf(request);
    const status = reply.statusCode;
    // Checked every minute from outside; only a failure says something.
    if (route === '/api/health' && status < 400) return;
    request.log.info(
      { method: request.method, route, status, ms: Math.round(reply.elapsedTime) },
      'Request completed'
    );
  });
}
