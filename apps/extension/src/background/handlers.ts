import { MAX_JOB_TEXT_LENGTH, MIN_JOB_TEXT_LENGTH, type ModelChoice } from '@contrate-me/shared';
import { loadExtensionConfig, saveExtensionConfig, type ExtensionConfig } from '../config.js';
import { canonicalLinkedInUrl } from '../extractors/linkedin-url.js';
import { normalizeText } from '../extractors/types.js';
import { jobUrlKey } from '../job-url.js';
import type {
  CheckStatusResponse,
  ExtensionRequest,
  ResponseMap,
  SimpleResponse,
  SubmitApplicationResponse
} from '../messages.js';
import {
  checkApiHealth,
  createApplication,
  findDuplicateApplication,
  invalidateApplicationsCache
} from './api-client.js';

const BADGE_BUSY = '#2563eb';
const BADGE_OK = '#16a34a';
const BADGE_ERROR = '#dc2626';

async function setBadge(text: string, color: string, tabId?: number): Promise<boolean> {
  try {
    await chrome.action.setBadgeBackgroundColor({ color, tabId });
    await chrome.action.setBadgeText({ text, tabId });
    return true;
  } catch {
    // Ignore if tab closed before badge update
    return false;
  }
}

async function flashBadge(text: string, color: string, tabId?: number): Promise<void> {
  if (!(await setBadge(text, color, tabId))) return;
  setTimeout(() => {
    void chrome.action.setBadgeText({ text: '', tabId }).catch(() => undefined);
  }, 3_500);
}

async function notify(title: string, message: string): Promise<void> {
  try {
    await chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title,
      message
    });
  } catch {
    // The badge is still shown when notifications are unavailable
  }
}

function applicationPageUrl(config: ExtensionConfig, id: string): string {
  return `${config.webBaseUrl}/applications/${encodeURIComponent(id)}`;
}

export interface SubmitPayload {
  jobUrl: string;
  rawJobText: string;
  model?: ModelChoice;
}

async function runSubmit(
  payload: SubmitPayload,
  rawJobText: string,
  tabId?: number
): Promise<SubmitApplicationResponse> {
  const config = await loadExtensionConfig();
  const created = await createApplication(config, {
    jobUrl: canonicalLinkedInUrl(payload.jobUrl),
    rawJobText,
    model: payload.model
  });
  if (!created.ok) {
    await flashBadge('!', BADGE_ERROR, tabId);
    return created;
  }

  const applicationUrl = applicationPageUrl(config, created.id);
  await flashBadge('OK', BADGE_OK, tabId);

  // The application exists now; failing to open its tab is not a failed submission.
  try {
    await chrome.tabs.create({ url: applicationUrl, active: true });
  } catch (err) {
    console.error('Contrate-me: could not open the application tab', err);
    return {
      ok: true,
      id: created.id,
      applicationUrl,
      warning: 'Vaga enviada, mas não foi possível abrir a aba. Abra a candidatura no Contrate-me.'
    };
  }

  return { ok: true, id: created.id, applicationUrl };
}

/** Submissions in progress, so a repeated click joins the running one instead of duplicating it. */
const inFlight = new Map<string, Promise<SubmitApplicationResponse>>();

export async function submitApplication(
  payload: SubmitPayload,
  tabId?: number
): Promise<SubmitApplicationResponse> {
  const rawJobText = payload.rawJobText.trim().slice(0, MAX_JOB_TEXT_LENGTH);
  if (rawJobText.length < MIN_JOB_TEXT_LENGTH) {
    await flashBadge('!', BADGE_ERROR, tabId);
    return {
      ok: false,
      error: `O texto da vaga precisa ter pelo menos ${MIN_JOB_TEXT_LENGTH} caracteres.`
    };
  }

  const key = `${jobUrlKey(payload.jobUrl)}\n${rawJobText}`;
  const running = inFlight.get(key);
  if (running) return running;

  const submission = runSubmit(payload, rawJobText, tabId).finally(() => inFlight.delete(key));
  inFlight.set(key, submission);
  return submission;
}

/**
 * Reads the selection from the page itself. `OnClickData.selectionText` collapses line breaks,
 * which flattens the job description's sections into one paragraph.
 */
async function readPageSelection(tabId: number, frameId?: number): Promise<string> {
  try {
    const [injection] = await chrome.scripting.executeScript<string>({
      target: { tabId, ...(frameId !== undefined ? { frameIds: [frameId] } : {}) },
      func: () => window.getSelection()?.toString() ?? ''
    });
    return typeof injection?.result === 'string' ? injection.result : '';
  } catch {
    // Pages that block injection (browser UI, PDF viewer, web stores)
    return '';
  }
}

/** Context menu action: submits the selected text of a page. */
export async function sendSelection(
  info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab
): Promise<void> {
  const tabId = tab?.id;
  await setBadge('...', BADGE_BUSY, tabId);

  const pageSelection = tabId !== undefined ? await readPageSelection(tabId, info.frameId) : '';
  const rawJobText = normalizeText(pageSelection || info.selectionText || '');
  const jobUrl = info.pageUrl || tab?.url || '';

  const result = await submitApplication({ jobUrl, rawJobText }, tabId);
  if (!result.ok) {
    await notify('Contrate-me: vaga não enviada', result.error);
  } else if (result.warning) {
    await notify('Contrate-me: vaga enviada', result.warning);
  }
}

async function checkStatus(jobUrl?: string): Promise<CheckStatusResponse> {
  const config = await loadExtensionConfig();
  const apiOnline = await checkApiHealth(config);
  const duplicate = apiOnline ? await findDuplicateApplication(config, jobUrl) : null;
  return { ok: true, config, apiOnline, duplicate };
}

async function openApplication(applicationId: string): Promise<SimpleResponse> {
  const config = await loadExtensionConfig();
  try {
    await chrome.tabs.create({ url: applicationPageUrl(config, applicationId), active: true });
    return { ok: true };
  } catch (err) {
    console.error('Contrate-me: could not open the application tab', err);
    return { ok: false, error: 'Não foi possível abrir a candidatura.' };
  }
}

async function saveConfig(next: ExtensionConfig): Promise<SimpleResponse> {
  try {
    const config = await saveExtensionConfig(next);
    invalidateApplicationsCache();
    return { ok: true, config };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erro ao salvar configuração.'
    };
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled request: ${JSON.stringify(value)}`);
}

/** Handles a validated popup request. */
export function handleRequest(
  request: ExtensionRequest
): Promise<ResponseMap[ExtensionRequest['type']]> {
  switch (request.type) {
    case 'CHECK_STATUS':
      return checkStatus(request.jobUrl);
    case 'SUBMIT_APPLICATION':
      return submitApplication({
        jobUrl: request.jobUrl,
        rawJobText: request.rawJobText,
        model: request.model
      });
    case 'OPEN_APPLICATION':
      return openApplication(request.applicationId);
    case 'SAVE_CONFIG':
      return saveConfig(request.config);
    default:
      return assertNever(request);
  }
}
