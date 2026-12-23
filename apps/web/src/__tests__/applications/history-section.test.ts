// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import type { ApplicationSummary } from '@contrate-me/shared';
import HistorySection from '../../features/applications/history/HistorySection.svelte';
import { appState } from '../../lib/app-state.svelte.js';
import { router } from '../../lib/router.svelte.js';

const NOT_SENT = {
  submittedAt: null,
  respondedAt: null,
  interviewAt: null,
  offerAt: null,
  outcome: null,
  outcomeAt: null
};

function summary(overrides: Partial<ApplicationSummary>): ApplicationSummary {
  return {
    id: 'app-1',
    jobUrl: null,
    jobTitle: 'Pessoa Desenvolvedora Back-End',
    companyName: 'Banco Exemplo',
    matchScore: 80,
    pageCount: null,
    densityPreset: 'normal',
    modelUsed: 'deepseek-flash',
    reasoningUsed: 'off',
    status: 'generated',
    hasPdf: true,
    hasDocx: true,
    tracking: NOT_SENT,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

let component: ReturnType<typeof mount> | null = null;
let phone = false;

async function render(tab: 'preparation' | 'tracking' | 'closed') {
  component = mount(HistorySection, { target: document.body, props: { tab } });
  await vi.waitFor(() => expect(document.querySelector('[role="tablist"]')).toBeTruthy());
  flushSync();
}

function search(value: string) {
  const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

const button = (name: string) =>
  [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === name);

beforeEach(() => {
  phone = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: phone,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {}
  }));
  vi.spyOn(appState, 'loadApplications').mockResolvedValue(undefined);
  appState.applications = [
    summary({}),
    summary({
      id: 'app-2',
      jobTitle: 'Pessoa Desenvolvedora Java',
      companyName: 'Loja Exemplo',
      tracking: { ...NOT_SENT, submittedAt: '2026-01-02T00:00:00.000Z' }
    })
  ];
});

afterEach(() => {
  if (component) void unmount(component);
  component = null;
  appState.applications = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('HistorySection', () => {
  it('points to the list where the search has results', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await render('preparation');

    search('java');

    expect(document.body.textContent).toContain('Nada encontrado nesta lista');
    button('Ver em Em acompanhamento (1)')?.click();
    expect(navigate).toHaveBeenCalledWith('/applications/tracking');
  });

  it('says how many applications the search found and clears it', async () => {
    await render('preparation');

    search('zzz');
    const status = () =>
      [...document.querySelectorAll('[role="status"]')].map((item) => item.textContent?.trim());
    expect(status()).toContain('0 candidaturas encontradas');
    expect(document.body.textContent).toContain('Nenhuma candidatura corresponde a “zzz”.');

    button('Limpar busca')?.click();
    flushSync();
    expect(document.body.textContent).toContain('Pessoa Desenvolvedora Back-End');
  });

  it('shows cards instead of the table on a phone', async () => {
    phone = true;
    await render('preparation');

    expect(document.querySelector('table')).toBeNull();
    expect(document.querySelectorAll('ul[aria-label="Lista de candidaturas"] > li')).toHaveLength(
      1
    );
  });
});
