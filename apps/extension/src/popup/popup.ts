import {
  MODEL_OPTIONS,
  MAX_JOB_TEXT_LENGTH,
  MIN_JOB_TEXT_LENGTH,
  REASONING_EFFORTS,
  type ModelOption,
  type ModelChoice,
  type ReasoningEffort
} from '@contrate-me/shared';
import { apiHostPermission, DEFAULT_CONFIG, normalizeBaseUrl } from '../config.js';
import type { ExtractedJob } from '../extractors/index.js';
import { send, type CheckStatusResponse } from '../messages.js';

/** Option values are `model:reasoning`; an empty value means the app's default. */
function parseModelChoice(value: string): ModelChoice | undefined {
  const [model, reasoning] = value.split(':');
  const isModel = (MODEL_OPTIONS as readonly string[]).includes(model ?? '');
  const isReasoning = (REASONING_EFFORTS as readonly string[]).includes(reasoning ?? '');
  return isModel && isReasoning
    ? { model: model as ModelOption, reasoning: reasoning as ReasoningEffort }
    : undefined;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento #${id} não encontrado.`);
  return el as T;
}

const apiStatusEl = byId<HTMLSpanElement>('api-status');
const duplicateBannerEl = byId<HTMLElement>('duplicate-banner');
const duplicateSummaryEl = byId<HTMLParagraphElement>('duplicate-summary');
const openDuplicateBtn = byId<HTMLButtonElement>('open-duplicate-btn');
const errorBannerEl = byId<HTMLElement>('error-banner');
const errorMessageEl = byId<HTMLParagraphElement>('error-message');
const sourceBadgeEl = byId<HTMLSpanElement>('source-badge');
const charCountEl = byId<HTMLSpanElement>('char-count');
const detectedMetaEl = byId<HTMLElement>('detected-meta');
const detectedTitleEl = byId<HTMLDivElement>('detected-title');
const detectedCompanyEl = byId<HTMLDivElement>('detected-company');
const jobUrlInput = byId<HTMLInputElement>('job-url');
const jobTextArea = byId<HTMLTextAreaElement>('job-text');
const modelSelect = byId<HTMLSelectElement>('model-select');
const submitBtn = byId<HTMLButtonElement>('submit-btn');
const apiBaseUrlInput = byId<HTMLInputElement>('api-base-url');
const webBaseUrlInput = byId<HTMLInputElement>('web-base-url');
const saveConfigBtn = byId<HTMLButtonElement>('save-config-btn');

let duplicateApplicationId: string | null = null;
let apiOnline = false;

function showError(message: string | null): void {
  if (!message) {
    errorBannerEl.classList.add('hidden');
    errorMessageEl.textContent = '';
    return;
  }
  errorMessageEl.textContent = message;
  errorBannerEl.classList.remove('hidden');
}

function updateCharCount(): void {
  const len = jobTextArea.value.trim().length;
  charCountEl.textContent = `${len.toLocaleString('pt-BR')} caracteres`;
  submitBtn.disabled = !apiOnline || len < MIN_JOB_TEXT_LENGTH;
}

function setApiStatus(online: boolean): void {
  apiOnline = online;
  apiStatusEl.className = `status-pill ${online ? 'status-online' : 'status-offline'}`;
  apiStatusEl.textContent = online ? 'API online' : 'API offline';
  updateCharCount();
}

function describeError(err: unknown): string {
  return err instanceof Error && err.message ? err.message : String(err);
}

/** Message shown when the background worker cannot be reached at all. */
function workerError(err: unknown): string {
  console.error('Contrate-me: background request failed', err);
  return `A extensão não respondeu (${describeError(err)}). Feche e abra o popup novamente.`;
}

async function checkStatus(jobUrl: string): Promise<void> {
  let res: CheckStatusResponse;
  try {
    res = await send({ type: 'CHECK_STATUS', jobUrl });
  } catch (err) {
    setApiStatus(false);
    showError(workerError(err));
    return;
  }

  if (!res.ok) {
    setApiStatus(false);
    showError(res.error);
    return;
  }

  apiBaseUrlInput.value = res.config.apiBaseUrl;
  webBaseUrlInput.value = res.config.webBaseUrl;
  setApiStatus(res.apiOnline);

  if (!res.apiOnline) {
    showError(
      `API inacessível em ${res.config.apiBaseUrl}. Inicie o Contrate-me com mise run dev.`
    );
  } else {
    showError(null);
  }

  if (res.duplicate) {
    duplicateApplicationId = res.duplicate.id;
    const parts = [res.duplicate.jobTitle, res.duplicate.companyName].filter(Boolean);
    duplicateSummaryEl.textContent = parts.join(' · ') || 'Candidatura existente';
    duplicateBannerEl.classList.remove('hidden');
  } else {
    duplicateApplicationId = null;
    duplicateBannerEl.classList.add('hidden');
  }
}

function showSource(label: string, strategy?: string): void {
  sourceBadgeEl.textContent = label;
  sourceBadgeEl.classList.remove('badge-loading');
  // The strategy helps diagnose poor extractions without cluttering the popup.
  sourceBadgeEl.title = strategy ? `Estratégia de extração: ${strategy}` : '';
}

function setExtracting(extracting: boolean): void {
  jobTextArea.disabled = extracting;
  jobTextArea.placeholder = extracting
    ? 'Lendo a vaga na página…'
    : 'Selecione o texto da vaga na página ou cole aqui…';
  if (extracting) {
    sourceBadgeEl.textContent = 'Lendo página…';
    sourceBadgeEl.classList.add('badge-loading');
  }
}

async function extractFromTab(tabId: number): Promise<void> {
  try {
    const results = await chrome.scripting.executeScript<ExtractedJob>({
      target: { tabId },
      files: ['extract-page.js']
    });
    const extracted = results[0]?.result;

    if (!extracted) {
      showSource('Colagem manual');
      return;
    }

    console.debug('Contrate-me: extracted', extracted.source, extracted.strategy);
    showSource(extracted.sourceLabel, extracted.strategy);
    jobUrlInput.value = extracted.url;
    jobTextArea.value = extracted.rawJobText.slice(0, MAX_JOB_TEXT_LENGTH);

    if (extracted.title || extracted.company) {
      detectedTitleEl.textContent = extracted.title ?? '';
      detectedCompanyEl.textContent = extracted.company ?? '';
      detectedMetaEl.classList.remove('hidden');
    }
  } catch (err) {
    console.warn('Contrate-me: could not read the tab', err);
    showSource('Colagem manual');
    showError(
      `Não foi possível ler esta aba automaticamente (${describeError(err)}). Selecione o texto da vaga ou cole abaixo.`
    );
  }
}

async function extractActiveTab(): Promise<void> {
  setExtracting(true);
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    jobUrlInput.value = tab?.url ?? '';
    if (tab?.id !== undefined && tab.url && /^https?:\/\//i.test(tab.url)) {
      await extractFromTab(tab.id);
    } else {
      showSource('Colagem manual');
    }
  } catch (err) {
    showSource('Colagem manual');
    showError(workerError(err));
  } finally {
    setExtracting(false);
  }

  updateCharCount();
  await checkStatus(jobUrlInput.value);
}

jobTextArea.addEventListener('input', updateCharCount);

openDuplicateBtn.addEventListener('click', async () => {
  if (!duplicateApplicationId) return;
  try {
    const res = await send({ type: 'OPEN_APPLICATION', applicationId: duplicateApplicationId });
    if (!res.ok) showError(res.error);
  } catch (err) {
    showError(workerError(err));
  }
});

submitBtn.addEventListener('click', async () => {
  showError(null);
  submitBtn.disabled = true;
  const originalLabel = submitBtn.textContent;
  submitBtn.textContent = 'Analisando…';

  const modelValue = parseModelChoice(modelSelect.value);
  try {
    const res = await send({
      type: 'SUBMIT_APPLICATION',
      jobUrl: jobUrlInput.value.trim(),
      rawJobText: jobTextArea.value.trim(),
      ...(modelValue ? { model: modelValue } : {})
    });

    if (res.ok && !res.warning) {
      window.close();
      return;
    }
    showError(res.ok ? (res.warning ?? null) : res.error);
  } catch (err) {
    showError(workerError(err));
  }

  submitBtn.textContent = originalLabel;
  updateCharCount();
});

/**
 * Asks for access to a custom API host. Must run before any `await` in the click handler:
 * browsers only show the permission prompt during the user's gesture.
 */
function requestApiHostPermission(apiBaseUrl: string): Promise<boolean> {
  const origin = apiHostPermission(normalizeBaseUrl(apiBaseUrl, DEFAULT_CONFIG.apiBaseUrl));
  if (!origin) return Promise.resolve(true);
  return chrome.permissions.request({ origins: [origin] }).catch((err: unknown) => {
    console.warn('Contrate-me: host permission request failed', err);
    return false;
  });
}

saveConfigBtn.addEventListener('click', async () => {
  const permission = requestApiHostPermission(apiBaseUrlInput.value);
  saveConfigBtn.disabled = true;
  showError(null);

  try {
    const granted = await permission;
    const res = await send({
      type: 'SAVE_CONFIG',
      config: {
        apiBaseUrl: apiBaseUrlInput.value,
        webBaseUrl: webBaseUrlInput.value
      }
    });

    if (!res.ok) {
      showError(res.error);
      return;
    }

    await checkStatus(jobUrlInput.value);
    if (!granted) {
      showError(
        'Configuração salva, mas sem permissão para acessar esta URL da API. Salve novamente e aceite a permissão.'
      );
    }
  } catch (err) {
    showError(workerError(err));
  } finally {
    saveConfigBtn.disabled = false;
  }
});

void extractActiveTab();
