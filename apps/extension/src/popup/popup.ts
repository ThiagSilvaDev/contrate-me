import {
  DEEPSEEK_MODELS,
  MAX_JOB_TEXT_LENGTH,
  MIN_JOB_TEXT_LENGTH,
  REASONING_EFFORTS,
  type DeepSeekModel,
  type ModelChoice,
  type ReasoningEffort
} from '@contrate-me/shared';
import type { ExtractedJob } from '../extractors/index.js';
import type {
  CheckStatusResponse,
  SimpleResponse,
  SubmitApplicationResponse
} from '../messages.js';

/** Option values are `model:reasoning`; an empty value means the app's default. */
function parseModelChoice(value: string): ModelChoice | undefined {
  const [model, reasoning] = value.split(':');
  const isModel = (DEEPSEEK_MODELS as readonly string[]).includes(model ?? '');
  const isReasoning = (REASONING_EFFORTS as readonly string[]).includes(reasoning ?? '');
  return isModel && isReasoning
    ? { model: model as DeepSeekModel, reasoning: reasoning as ReasoningEffort }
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

async function checkStatus(jobUrl: string): Promise<void> {
  const res = await chrome.runtime.sendMessage<CheckStatusResponse>({
    type: 'CHECK_STATUS',
    jobUrl
  });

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

async function extractActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) {
    sourceBadgeEl.textContent = 'Colagem manual';
    jobUrlInput.value = tab?.url ?? '';
    updateCharCount();
    await checkStatus(jobUrlInput.value);
    return;
  }

  jobUrlInput.value = tab.url;

  try {
    const results = await chrome.scripting.executeScript<ExtractedJob>({
      target: { tabId: tab.id },
      files: ['extract-page.js']
    });
    const extracted = results[0]?.result;

    if (extracted) {
      sourceBadgeEl.textContent = extracted.sourceLabel;
      jobUrlInput.value = extracted.url;
      jobTextArea.value = extracted.rawJobText.slice(0, MAX_JOB_TEXT_LENGTH);

      if (extracted.title || extracted.company) {
        detectedTitleEl.textContent = extracted.title ?? '';
        detectedCompanyEl.textContent = extracted.company ?? '';
        detectedMetaEl.classList.remove('hidden');
      }
    } else {
      sourceBadgeEl.textContent = 'Colagem manual';
    }
  } catch {
    sourceBadgeEl.textContent = 'Colagem manual';
    showError(
      'Não foi possível ler esta aba automaticamente. Selecione o texto da vaga ou cole abaixo.'
    );
  }

  updateCharCount();
  await checkStatus(jobUrlInput.value);
}

jobTextArea.addEventListener('input', updateCharCount);

openDuplicateBtn.addEventListener('click', () => {
  if (!duplicateApplicationId) return;
  void chrome.runtime.sendMessage({
    type: 'OPEN_APPLICATION',
    applicationId: duplicateApplicationId
  });
});

submitBtn.addEventListener('click', async () => {
  showError(null);
  submitBtn.disabled = true;
  const originalLabel = submitBtn.textContent;
  submitBtn.textContent = 'Analisando…';

  const modelValue = parseModelChoice(modelSelect.value);
  const res = await chrome.runtime.sendMessage<SubmitApplicationResponse>({
    type: 'SUBMIT_APPLICATION',
    jobUrl: jobUrlInput.value.trim(),
    rawJobText: jobTextArea.value.trim(),
    ...(modelValue ? { model: modelValue } : {})
  });

  if (!res.ok) {
    showError(res.error);
    submitBtn.textContent = originalLabel;
    updateCharCount();
    return;
  }

  window.close();
});

saveConfigBtn.addEventListener('click', async () => {
  saveConfigBtn.disabled = true;
  const res = await chrome.runtime.sendMessage<SimpleResponse>({
    type: 'SAVE_CONFIG',
    config: {
      apiBaseUrl: apiBaseUrlInput.value,
      webBaseUrl: webBaseUrlInput.value
    }
  });
  saveConfigBtn.disabled = false;

  if (!res.ok) {
    showError(res.error);
    return;
  }

  await checkStatus(jobUrlInput.value);
});

void extractActiveTab();
