import {
  ApiErrorBodySchema,
  ApplicationSummarySchema,
  type ModelChoice
} from '@contrate-me/shared';
import type { ExtensionConfig } from '../config.js';
import { jobUrlKey } from '../job-url.js';
import type { DuplicateMatch } from '../messages.js';

/** HTTP calls from the background worker to the Contrate-me API. */

const HEALTH_TIMEOUT_MS = 3_000;
const LIST_TIMEOUT_MS = 3_000;
/** Creating an application runs the AI job analysis before the API responds. */
export const SUBMIT_TIMEOUT_MS = 180_000;
/** How long the application list is reused for duplicate checks between popup openings. */
export const LIST_CACHE_TTL_MS = 30_000;

// Only the fields the extension reads: a change elsewhere in the summary contract (tracking,
// models…) must not silently turn off the duplicate check of an older extension build.
const DuplicateCandidateListSchema = ApplicationSummarySchema.pick({
  id: true,
  jobUrl: true,
  jobTitle: true,
  companyName: true,
  createdAt: true
}).array();
type DuplicateCandidate = DuplicateMatch & { jobUrl: string | null };

const CreatedApplicationSchema = ApplicationSummarySchema.pick({ id: true });

class TimeoutError extends Error {}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    throw controller.signal.aborted ? new TimeoutError(`Timed out after ${timeoutMs} ms`) : err;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkApiHealth(config: ExtensionConfig): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(
      `${config.apiBaseUrl}/api/health`,
      { method: 'GET' },
      HEALTH_TIMEOUT_MS
    );
    return res.ok;
  } catch {
    return false;
  }
}

let listCache: {
  apiBaseUrl: string;
  expiresAt: number;
  rows: Promise<DuplicateCandidate[] | null>;
} | null = null;

/** Drops the cached application list, e.g. after an application is created. */
export function invalidateApplicationsCache(): void {
  listCache = null;
}

async function fetchApplications(config: ExtensionConfig): Promise<DuplicateCandidate[] | null> {
  try {
    const res = await fetchWithTimeout(
      `${config.apiBaseUrl}/api/applications`,
      { method: 'GET' },
      LIST_TIMEOUT_MS
    );
    if (!res.ok) return null;
    const parsed = DuplicateCandidateListSchema.safeParse(await res.json());
    if (!parsed.success) {
      console.warn('Contrate-me: unexpected application list from the API', parsed.error.issues);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

/** The application list, reused for `LIST_CACHE_TTL_MS`. Failures are not cached. */
function loadApplications(config: ExtensionConfig): Promise<DuplicateCandidate[] | null> {
  const now = Date.now();
  if (listCache && listCache.apiBaseUrl === config.apiBaseUrl && listCache.expiresAt > now) {
    return listCache.rows;
  }
  const entry = {
    apiBaseUrl: config.apiBaseUrl,
    expiresAt: now + LIST_CACHE_TTL_MS,
    rows: fetchApplications(config)
  };
  listCache = entry;
  void entry.rows.then((rows) => {
    if (rows === null && listCache === entry) listCache = null;
  });
  return entry.rows;
}

/**
 * Finds an application created from the same posting. Matching runs on the client because the
 * API has no lookup by URL; the list is cached briefly so each popup opening does not refetch it.
 */
export async function findDuplicateApplication(
  config: ExtensionConfig,
  jobUrl?: string
): Promise<DuplicateMatch | null> {
  if (!jobUrl) return null;
  const target = jobUrlKey(jobUrl);
  if (!target) return null;

  const rows = await loadApplications(config);
  const match = rows?.find((row) => row.jobUrl && jobUrlKey(row.jobUrl) === target);
  if (!match) return null;

  return {
    id: match.id,
    jobTitle: match.jobTitle,
    companyName: match.companyName,
    createdAt: match.createdAt
  };
}

export type CreateApplicationResult = { ok: true; id: string } | { ok: false; error: string };

/** `POST /api/applications`, with the API's own error message on failure. */
export async function createApplication(
  config: ExtensionConfig,
  input: { jobUrl: string; rawJobText: string; model?: ModelChoice }
): Promise<CreateApplicationResult> {
  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${config.apiBaseUrl}/api/applications`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobUrl: input.jobUrl,
          rawJobText: input.rawJobText,
          ...input.model
        })
      },
      SUBMIT_TIMEOUT_MS
    );
  } catch (err) {
    if (err instanceof TimeoutError) {
      return {
        ok: false,
        error:
          'A API demorou demais para responder. A vaga pode ter sido criada; confira no Contrate-me.'
      };
    }
    console.warn('Contrate-me: could not reach the API', err);
    return {
      ok: false,
      error: `Não foi possível conectar à API em ${config.apiBaseUrl}. Verifique se o Contrate-me está rodando.`
    };
  }

  const body: unknown = await res.json().catch(() => undefined);

  if (!res.ok) {
    const apiError = ApiErrorBodySchema.safeParse(body);
    return {
      ok: false,
      error: apiError.success ? apiError.data.error : `Falha ao enviar vaga (HTTP ${res.status}).`
    };
  }

  const created = CreatedApplicationSchema.safeParse(body);
  if (!created.success) {
    console.error('Contrate-me: unexpected response creating an application', body);
    return { ok: false, error: 'A API respondeu em um formato inesperado.' };
  }

  invalidateApplicationsCache();
  return { ok: true, id: created.data.id };
}
