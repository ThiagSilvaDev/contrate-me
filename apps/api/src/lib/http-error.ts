import type { z } from 'zod';

export interface HttpErrorOptions {
  code?: string;
  details?: unknown;
}

export class HttpError extends Error {
  readonly statusCode: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(statusCode: number, message: string, options?: HttpErrorOptions) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = options?.code;
    this.details = options?.details;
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
