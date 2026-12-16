import type { z } from 'zod';

export interface HttpErrorOptions {
  code?: string;
  details?: unknown;
  /** Whether repeating the same chat turn may work; most of these errors need a change first. */
  retryable?: boolean;
}

export class HttpError extends Error {
  readonly statusCode: number;
  readonly code?: string;
  readonly details?: unknown;
  readonly retryable: boolean;

  constructor(statusCode: number, message: string, options?: HttpErrorOptions) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = options?.code;
    this.details = options?.details;
    this.retryable = options?.retryable ?? false;
  }
}

export function parseBodyOrThrow<S extends z.ZodTypeAny>(
  schema: S,
  body: unknown,
  errorMessage: string
): z.output<S> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, errorMessage, { details: parsed.error.flatten() });
  }
  return parsed.data;
}
