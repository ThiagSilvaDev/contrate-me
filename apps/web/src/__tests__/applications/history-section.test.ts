// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { EMPTY_TRACKING, type ApplicationSummary } from '@vitfolio/shared';
import HistorySection from '../../features/applications/history/HistorySection.svelte';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import { router } from '../../lib/router.svelte.js';
import HistoryPage from '../../pages/HistoryPage.svelte';
import { buildSettings } from '../fixtures.js';
import { buildFilledProfile } from '../profile/import/import-fixtures.js';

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
    tracking: EMPTY_TRACKING,
    source: null,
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
      tracking: { ...EMPTY_TRACKING, submittedAt: '2026-01-02T00:00:00.000Z' }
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

describe('HistoryPage', () => {
  const starts = () =>
    [...document.querySelectorAll('button')].filter(
      (item) => item.textContent?.trim() === 'Nova candidatura'
    );

  afterEach(() => {
    appState.applicationsLoaded = false;
    appState.checkingSetup = true;
    appState.settings = null;
    appState.profile = null;
  });

  it('has one button to start an application, inside the list only while it is empty', async () => {
    Object.assign(appState, {
      applicationsLoaded: true,
      checkingSetup: false,
      settings: buildSettings(),
      profile: buildFilledProfile()
    });
    component = mount(HistoryPage, { target: document.body, props: { tab: null } });
    await vi.waitFor(() => expect(document.querySelector('[role="tablist"]')).toBeTruthy());
    expect(starts().map((item) => Boolean(item.closest('header')))).toEqual([true]);

    appState.applications = [];
    await vi.waitFor(() =>
      expect(starts().map((item) => Boolean(item.closest('header')))).toEqual([false])
    );
  });
});

describe('HistorySection', () => {
  it('points to the list where the search has results', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await render('preparation');

    search('java');

    expect(document.body.textContent).toContain('Nada encontrado nesta lista');
    button('Ver em Enviadas (1)')?.click();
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

  it('sets, shows and clears where a job was found from the status menu', async () => {
    Element.prototype.getAnimations ??= () => [];
    Element.prototype.scrollIntoView ??= () => {};
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    globalThis.PointerEvent ??= MouseEvent as unknown as typeof PointerEvent;
    const save = vi
      .spyOn(api, 'updateApplicationSource')
      .mockImplementation(async (_id, source) => ({ source }));
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      flushSync();
    };
    const press = async (target: Element, key: string) => {
      (target as HTMLElement).focus();
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await settle();
    };
    const choose = async (label: string) => {
      await press(document.querySelector('td [aria-label*="Alterar status"]')!, 'Enter');
      await press(document.querySelector('[data-slot="dropdown-menu-sub-trigger"]')!, 'ArrowRight');
      const options = [...document.querySelectorAll('[role="menuitemradio"]')];
      await press(options.find((item) => item.textContent?.trim() === label)!, 'Enter');
    };
    await render('tracking');

    await choose('Indicação');
    expect(save).toHaveBeenLastCalledWith('app-2', 'referral');
    expect(document.querySelector('td p')?.textContent?.trim()).toBe('Loja Exemplo · Indicação');

    await choose('Não informar');
    expect(save).toHaveBeenLastCalledWith('app-2', null);
    expect(document.querySelector('td p')?.textContent?.trim()).toBe('Loja Exemplo');

    // A failed save keeps what was there, and the same choice can be made again.
    save.mockRejectedValueOnce(new Error('Sem conexão'));
    await choose('Gupy');
    expect(document.querySelector('td p')?.textContent?.trim()).toBe('Loja Exemplo');
    await choose('Gupy');
    expect(save.mock.calls.slice(-2)).toEqual([
      ['app-2', 'gupy'],
      ['app-2', 'gupy']
    ]);
    expect(document.querySelector('td p')?.textContent?.trim()).toBe('Loja Exemplo · Gupy');

    // Nothing else can be chosen until the save ends.
    let saved!: () => void;
    save.mockReturnValueOnce(new Promise((resolve) => (saved = () => resolve({ source: null }))));
    await choose('Não informar');
    const trigger = document.querySelector<HTMLButtonElement>('td [aria-label*="Alterar status"]')!;
    expect(trigger.disabled).toBe(true);
    saved();
    await settle();
    expect(trigger.disabled).toBe(false);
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
