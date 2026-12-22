import { ApiErrorBodySchema, UNAUTHENTICATED_CODE } from '@contrate-me/shared';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Builds an ApiError from a failed response body (`{ error, code }` when the API sent one). */
export function toApiError(status: number, body: unknown): ApiError {
  const parsed = ApiErrorBodySchema.safeParse(body);
  const fallback = `Erro HTTP ${status}`;
  if (!parsed.success) return new ApiError(fallback, status);
  return new ApiError(parsed.data.error || fallback, status, parsed.data.code);
}

let handleUnauthenticated = (): void => {};

/** Sets what happens when the API answers that nobody is signed in. */
export function onUnauthenticated(handler: () => void): void {
  handleUnauthenticated = handler;
}

function failedResponse(status: number, body: unknown): ApiError {
  const error = toApiError(status, body);
  if (error.code === UNAUTHENTICATED_CODE) handleUnauthenticated();
  return error;
}

const OFFLINE_MESSAGE =
  'Não foi possível falar com o servidor. Confira se ele está rodando e tente de novo.';

/**
 * Runs a network step, turning the browser's own English failures ("Failed to
 * fetch") into a message for the user. A request aborted on purpose stays as it is.
 */
export async function reachServer<T>(step: () => Promise<T>, signal?: AbortSignal | null) {
  try {
    return await step();
  } catch (err) {
    if (err instanceof ApiError || signal?.aborted) throw err;
    throw new ApiError(OFFLINE_MESSAGE, 0, 'OFFLINE');
  }
}

export function parseJsonOrNull(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/**
 * The part of a Zod schema the client needs. Typed structurally so the web app
 * does not depend on `zod` directly; every schema from `@contrate-me/shared` fits.
 */
export interface ResponseSchema<T> {
  safeParse(
    value: unknown
  ): { success: true; data: T } | { success: false; error: { message: string } };
}

/** Responses are checked against their schema only in development and tests. */
const VALIDATE_RESPONSES = import.meta.env.DEV || import.meta.env.MODE === 'test';

/**
 * Checks a successful body against its schema in development and tests, so a
 * contract drift between API and web fails loudly. Production trusts the API and
 * casts, keeping the hot path free of parsing. The raw body is returned either way,
 * so both modes hand callers the same value.
 */
export function checkResponse<T>(path: string, body: unknown, schema?: ResponseSchema<T>): T {
  if (schema && VALIDATE_RESPONSES) {
    const result = schema.safeParse(body);
    if (!result.success) {
      console.error(`[api] Response of ${path} does not match its schema`, result.error, body);
      throw new Error(`Response of ${path} does not match its schema: ${result.error.message}`);
    }
  }
  return body as T;
}

function withHeaders(init: RequestInit | undefined, extra?: Record<string, string>): RequestInit {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
    ...extra
  };
  if (init?.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  return { ...init, headers };
}

/**
 * Sends a request whose response is read as JSON. With a schema, the body is
 * validated in development and tests (see `checkResponse`).
 */
export async function request<T>(
  path: string,
  init?: RequestInit,
  schema?: ResponseSchema<T>
): Promise<T> {
  const { res, text } = await reachServer(async () => {
    const res = await fetch(path, withHeaders(init));
    return { res, text: await res.text() };
  }, init?.signal);
  const json = parseJsonOrNull(text);

  if (!res.ok) throw failedResponse(res.status, json);

  return checkResponse(path, json, schema);
}

/**
 * Opens a request whose body is read as a stream (server-sent events). It fails the
 * same way `request` does: an offline server or an error status becomes an ApiError.
 */
export async function openStream(path: string, init?: RequestInit): Promise<Response> {
  return reachServer(async () => {
    const res = await fetch(path, withHeaders(init, { Accept: 'text/event-stream' }));
    if (!res.ok || !res.body) {
      throw failedResponse(res.status, parseJsonOrNull(await res.text()));
    }
    return res;
  }, init?.signal);
}

export function postJson<T>(path: string, body?: unknown, schema?: ResponseSchema<T>): Promise<T> {
  return request<T>(
    path,
    {
      method: 'POST',
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    },
    schema
  );
}

export function putJson<T>(path: string, body: unknown, schema?: ResponseSchema<T>): Promise<T> {
  return request<T>(path, { method: 'PUT', body: JSON.stringify(body) }, schema);
}

export function patchJson<T>(path: string, body: unknown, schema?: ResponseSchema<T>): Promise<T> {
  return request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }, schema);
}
