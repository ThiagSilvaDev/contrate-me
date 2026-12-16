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
  const parsed = body as { error?: string; code?: string } | null;
  return new ApiError(parsed?.error || `Erro HTTP ${status}`, status, parsed?.code);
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

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined)
  };
  if (init?.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const { res, text } = await reachServer(async () => {
    const res = await fetch(path, { ...init, headers });
    return { res, text: await res.text() };
  }, init?.signal);
  const json = parseJsonOrNull(text);

  if (!res.ok) throw toApiError(res.status, json);

  return json as T;
}

export function postJson<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
}

export function putJson<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: 'PUT',
    body: JSON.stringify(body)
  });
}

export function patchJson<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: 'PATCH',
    body: JSON.stringify(body)
  });
}
