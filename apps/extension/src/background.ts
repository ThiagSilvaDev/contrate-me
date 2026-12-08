import { MAX_JOB_TEXT_LENGTH, MIN_JOB_TEXT_LENGTH, type DeepSeekModel } from '@contrate-me/shared';
import { loadExtensionConfig, saveExtensionConfig, type ExtensionConfig } from './config.js';
import { canonicalLinkedInUrl, normalizeText } from './extractors/index.js';
import { jobUrlKey } from './job-url.js';
import type {
  CheckStatusResponse,
  DuplicateMatch,
  ExtensionRequest,
  SimpleResponse,
  SubmitApplicationResponse
} from './messages.js';

const CONTEXT_MENU_ID = 'contrate-me-send-selection';

async function checkApiHealth(config: ExtensionConfig): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3_000);
    const res = await fetch(`${config.apiBaseUrl}/api/health`, {
      method: 'GET',
      signal: controller.signal
    }).finally(() => clearTimeout(timer));
    return res.ok;
  } catch {
    return false;
  }
}

async function findDuplicateApplication(
  config: ExtensionConfig,
  jobUrl?: string
): Promise<DuplicateMatch | null> {
  if (!jobUrl) return null;
  const target = jobUrlKey(jobUrl);
  if (!target) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3_000);
    const res = await fetch(`${config.apiBaseUrl}/api/applications`, {
      method: 'GET',
      signal: controller.signal
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return null;

    const rows = (await res.json()) as Array<{
      id: string;
      jobUrl: string | null;
      jobTitle: string;
      companyName: string;
      createdAt: string;
    }>;

    const match = rows.find((row) => row.jobUrl && jobUrlKey(row.jobUrl) === target);
    if (!match) return null;

    return {
      id: match.id,
      jobTitle: match.jobTitle,
      companyName: match.companyName,
      createdAt: match.createdAt
    };
  } catch {
    return null;
  }
}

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

async function notifyError(message: string): Promise<void> {
  try {
    await chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title: 'Contrate-me: vaga não enviada',
      message
    });
  } catch {
    // The red badge is still shown when notifications are unavailable
  }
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

async function sendSelection(info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab) {
  const tabId = tab?.id;
  await setBadge('...', '#2563eb', tabId);

  const pageSelection = tabId !== undefined ? await readPageSelection(tabId, info.frameId) : '';
  const rawJobText = normalizeText(pageSelection || info.selectionText || '');
  const jobUrl = info.pageUrl || tab?.url || '';

  const result = await submitApplication({ jobUrl, rawJobText }, tabId);
  if (!result.ok) {
    await notifyError(result.error);
  }
}

async function submitApplication(
  payload: {
    jobUrl: string;
    rawJobText: string;
    model?: DeepSeekModel;
  },
  tabId?: number
): Promise<SubmitApplicationResponse> {
  const config = await loadExtensionConfig();
  const trimmedText = payload.rawJobText.trim().slice(0, MAX_JOB_TEXT_LENGTH);

  if (trimmedText.length < MIN_JOB_TEXT_LENGTH) {
    await flashBadge('!', '#dc2626', tabId);
    return {
      ok: false,
      error: `O texto da vaga precisa ter pelo menos ${MIN_JOB_TEXT_LENGTH} caracteres.`
    };
  }

  try {
    const res = await fetch(`${config.apiBaseUrl}/api/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobUrl: canonicalLinkedInUrl(payload.jobUrl),
        rawJobText: trimmedText,
        ...(payload.model ? { model: payload.model } : {})
      })
    });

    const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!res.ok || !data.id) {
      await flashBadge('!', '#dc2626', tabId);
      return {
        ok: false,
        error: data.error || `Falha ao enviar vaga (HTTP ${res.status}).`
      };
    }

    const applicationUrl = `${config.webBaseUrl}/applications/${encodeURIComponent(data.id)}`;
    await flashBadge('OK', '#16a34a', tabId);
    await chrome.tabs.create({ url: applicationUrl, active: true });

    return { ok: true, id: data.id, applicationUrl };
  } catch {
    await flashBadge('!', '#dc2626', tabId);
    return {
      ok: false,
      error: `Não foi possível conectar à API em ${config.apiBaseUrl}. Verifique se o Contrate-me está rodando.`
    };
  }
}

function registerContextMenu(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: 'Enviar seleção para o Contrate-me',
      contexts: ['selection']
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  registerContextMenu();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID) return;
  void sendSelection(info, tab);
});

chrome.runtime.onMessage.addListener((rawMessage, _sender, sendResponse) => {
  const message = rawMessage as ExtensionRequest;

  if (message.type === 'CHECK_STATUS') {
    void (async (): Promise<CheckStatusResponse> => {
      const config = await loadExtensionConfig();
      const apiOnline = await checkApiHealth(config);
      const duplicate = apiOnline ? await findDuplicateApplication(config, message.jobUrl) : null;
      return { ok: true, config, apiOnline, duplicate };
    })().then(sendResponse);
    return true;
  }

  if (message.type === 'SUBMIT_APPLICATION') {
    void submitApplication({
      jobUrl: message.jobUrl,
      rawJobText: message.rawJobText,
      model: message.model
    }).then(sendResponse);
    return true;
  }

  if (message.type === 'OPEN_APPLICATION') {
    void (async (): Promise<SimpleResponse> => {
      const config = await loadExtensionConfig();
      const url = `${config.webBaseUrl}/applications/${encodeURIComponent(message.applicationId)}`;
      await chrome.tabs.create({ url, active: true });
      return { ok: true };
    })().then(sendResponse);
    return true;
  }

  if (message.type === 'SAVE_CONFIG') {
    void saveExtensionConfig(message.config)
      .then((config): SimpleResponse => ({ ok: true, config }))
      .catch(
        (err: unknown): SimpleResponse => ({
          ok: false,
          error: err instanceof Error ? err.message : 'Erro ao salvar configuração.'
        })
      )
      .then(sendResponse);
    return true;
  }

  return false;
});
