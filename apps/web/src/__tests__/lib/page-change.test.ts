// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../App.svelte';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import { router } from '../../lib/router.svelte.js';
import { session } from '../../lib/session.svelte.js';
import { buildApplicationDetail, buildSettings } from '../fixtures.js';
import { buildFilledProfile } from '../profile/import/import-fixtures.js';
import { stubScreen } from '../screen.js';
import { stubMenuApis } from '../select-option.js';

const application = buildApplicationDetail({ jobTitle: 'Analista de Dados', fitAssessment: null });

let app: ReturnType<typeof mount> | null = null;

async function settle() {
  for (let i = 0; i < 8; i++) await tick();
  await new Promise((resolve) => setTimeout(resolve, 10));
  flushSync();
}

const heading = () => document.querySelector('h1')?.textContent?.trim();
const waitForHeading = (expected: string) =>
  vi.waitFor(() => expect(heading()).toBe(expected), { timeout: 8000 });

beforeEach(() => {
  stubScreen();
  stubMenuApis();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  Element.prototype.scrollTo ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  session.user = { id: 'ana', email: 'ana@exemplo.com', name: '', role: 'member' };
  vi.spyOn(api, 'getSettings').mockResolvedValue(buildSettings());
  vi.spyOn(api, 'getProfile').mockResolvedValue(buildFilledProfile());
  vi.spyOn(api, 'getHealth').mockReturnValue(new Promise(() => {}));
  vi.spyOn(api, 'listApplications').mockResolvedValue([application]);
  vi.spyOn(api, 'getApplication').mockResolvedValue(application);
  vi.spyOn(api, 'getApplicationUsage').mockReturnValue(new Promise(() => {}));
  vi.spyOn(api, 'getChat').mockResolvedValue({
    messages: [
      {
        id: 'm1',
        applicationId: application.id,
        role: 'user',
        text: 'Vaga de Analista de Dados',
        status: 'ok',
        cards: [],
        references: [],
        createdAt: '2026-12-15T10:00:00.000Z'
      }
    ],
    checkpoints: []
  });
});

afterEach(async () => {
  if (app) await unmount(app);
  app = null;
  await settle();
  session.user = null;
  appState.applications = [];
  appState.profile = null;
  appState.settings = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('names the tab and moves the keyboard to the page that opens after a chat', async () => {
  await router.navigate('/applications/app', true);
  app = mount(App, { target: document.body });
  await waitForHeading('Analista de Dados');
  await settle();
  expect(document.title).toBe('Analista de Dados · Vitfolio');

  const back = document.querySelector<HTMLButtonElement>('button[aria-label^="Voltar"]')!;
  back.focus();
  back.click();
  await waitForHeading('Candidaturas');
  await settle();
  expect(document.title).toBe('Candidaturas · Vitfolio');
  expect(document.activeElement?.tagName).toBe('MAIN');
});

it('goes back from a chat to the page it was opened from, as it was left', async () => {
  await router.navigate('/applications/preparation', true);
  app = mount(App, { target: document.body });
  await waitForHeading('Candidaturas');
  await settle();
  const main = document.querySelector('main')!;
  const scrollTo = vi.spyOn(main, 'scrollTo');
  const search = () => document.querySelector<HTMLInputElement>('input[type="search"]')!;
  const sortedBy = () => document.querySelector('th[aria-sort]')?.textContent?.trim();
  search().value = 'analista';
  search().dispatchEvent(new Event('input', { bubbles: true }));
  [...document.querySelectorAll<HTMLButtonElement>('th button')]
    .find((button) => button.textContent?.trim() === 'Aderência')!
    .click();
  await settle();
  main.scrollTop = 320;

  await router.navigate('/applications/app');
  await waitForHeading('Analista de Dados');
  await settle();
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });

  document
    .querySelector<HTMLButtonElement>('button[aria-label="Voltar para Candidaturas"]')!
    .click();
  await waitForHeading('Candidaturas');
  await settle();
  expect(router.path).toBe('/applications/preparation');
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 320, behavior: 'instant' });
  expect([search().value, sortedBy()]).toEqual(['analista', 'Aderência']);

  // Opening the list again is another visit, which starts with everything in sight.
  await router.navigate('/profile');
  await waitForHeading('Perfil mestre');
  await router.navigate('/applications/preparation');
  await waitForHeading('Candidaturas');
  await settle();
  expect([search().value, sortedBy()]).toEqual(['', 'Atualizada']);
});
