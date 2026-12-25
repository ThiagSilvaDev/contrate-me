// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FullProfile, SettingsResponse } from '@vitfolio/shared';
import App from '../../App.svelte';
import { ApiError } from '../../lib/api/http.js';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import { confirmDialog } from '../../lib/confirm.svelte.js';
import { router } from '../../lib/router.svelte.js';
import { session } from '../../lib/session.svelte.js';
import { buildApplicationDetail, buildSettings } from '../fixtures.js';
import {
  buildDraft,
  buildFilledProfile,
  buildProfile,
  SOURCE_TEXT
} from '../profile/import/import-fixtures.js';
import { stubMenuApis } from '../select-option.js';

let app: ReturnType<typeof mount> | null = null;
/** What the server would keep. */
let settings: SettingsResponse;
let profile: FullProfile;
/** Every title the page has shown, to see that nothing came up before the welcome. */
let titles: string[];
let observer: MutationObserver;

const label = (item: Element) => (item.textContent ?? '').replace(/\s+/g, ' ').trim();
const text = () => label(document.body);
const title = () => {
  const heading = document.querySelector('h1');
  return heading ? label(heading) : '';
};
const button = (name: string | RegExp) =>
  [...document.querySelectorAll('button')].find((item) => {
    const itemName = item.getAttribute('aria-label') ?? label(item);
    return typeof name === 'string' ? itemName === name : name.test(itemName);
  });
const field = (id: string) => document.getElementById(id) as HTMLInputElement;

async function settle() {
  for (let i = 0; i < 8; i++) await tick();
  await new Promise((resolve) => setTimeout(resolve, 10));
  flushSync();
}
const waitForTitle = (expected: string | RegExp) =>
  vi.waitFor(
    () =>
      typeof expected === 'string'
        ? expect(title()).toBe(expected)
        : expect(title()).toMatch(expected),
    { timeout: 8000 }
  );
async function press(name: string | RegExp) {
  await vi.waitFor(() => expect(button(name), String(name)).toBeDefined());
  button(name)!.click();
  await settle();
}
async function type(id: string, value: string) {
  field(id).value = value;
  field(id).dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}

/** A request the test answers when it wants to. */
function pending<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

/** What a reload does to the page: the same address and history, and no memory. */
async function reload() {
  await unmount(app!);
  app = mount(App, { target: document.body });
  await settle();
}

async function open(path = '/') {
  await router.navigate(path, true);
  app = mount(App, { target: document.body });
  await settle();
}

const START = 'Seu currículo começa aqui';
const IMPORT = 'Use o que você já tem';
const PASTE = /^Colar o texto do currículo/;
/** The page beside the form. */
const page = () => label(document.querySelector('[aria-label="Prévia do currículo"]')!);

beforeEach(() => {
  stubMenuApis();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  window.matchMedia ??= (query) =>
    ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as never;
  settings = buildSettings();
  profile = buildProfile();
  appState.settings = null;
  appState.profile = null;
  appState.applications = [];
  session.user = { id: 'ana', email: 'ana@exemplo.com', name: '', role: 'member' };
  vi.spyOn(api, 'getSettings').mockImplementation(async () => settings);
  vi.spyOn(api, 'getProfile').mockImplementation(async () => profile);
  vi.spyOn(api, 'listApplications').mockResolvedValue([]);
  vi.spyOn(api, 'getHealth').mockReturnValue(new Promise(() => {}));
  vi.spyOn(api, 'updateSettings').mockImplementation(async (input) => {
    const now = '2026-12-24T10:00:00.000Z';
    settings = {
      ...settings,
      ...(input.welcomeSeen ? { welcomeSeenAt: now } : {}),
      ...(input.firstStepsDismissed ? { firstStepsDismissedAt: now } : {})
    };
    return settings;
  });
  vi.spyOn(api, 'updateProfile').mockImplementation(async (basics) => {
    profile = { ...profile, basics: { ...profile.basics, ...basics } };
    return profile;
  });
  titles = [];
  observer = new MutationObserver(() => {
    if (title() && titles.at(-1) !== title()) titles.push(title());
  });
  observer.observe(document, { subtree: true, childList: true, characterData: true });
});

afterEach(async () => {
  observer.disconnect();
  confirmDialog.cancel();
  if (app) void unmount(app);
  app = null;
  await settle();
  session.user = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('who sees the welcome', () => {
  it('opens instead of Início for a new person, with nothing before it', async () => {
    await open();
    await waitForTitle(START);
    expect(router.path).toBe('/welcome');
    expect(titles).toEqual([START]);
    expect(document.activeElement?.tagName).toBe('H1');
    expect(button('Nova candidatura')).toBeUndefined();
  });

  it('stays away from people who already use the app', async () => {
    profile = buildFilledProfile();
    await open();
    await waitForTitle('Início');
    expect(titles).toEqual(['Início']);
    expect(api.updateSettings).not.toHaveBeenCalled();
  });

  it('lets a deep link open and waits for the first Início', async () => {
    await open('/applications');
    await waitForTitle('Candidaturas');
    expect(router.path).toBe('/applications');
    await press(/^Início$/);
    await waitForTitle(START);
    expect(titles).not.toContain('Início');
  });

  it('never shows Início behind the settings to a new person who opened them first', async () => {
    await open('/settings');
    await vi.waitFor(() => expect(button('Abrir as boas-vindas')).toBeDefined());
    await settle();
    expect.soft(titles).not.toContain('Início');
    expect(router.path).toBe('/settings');
    await press('Fechar configurações');
    await waitForTitle(START);
    expect(router.path).toBe('/welcome');
    expect(titles).not.toContain('Início');
  });

  it('keeps Início behind the settings for everyone else', async () => {
    profile = buildFilledProfile();
    await open('/settings');
    await vi.waitFor(() => expect(titles).toContain('Início'));
    expect(router.path).toBe('/settings');
    await press('Fechar configurações');
    await waitForTitle('Início');
    expect(router.path).toBe('/');
  });

  it('opens Início when the settings cannot be read', async () => {
    vi.mocked(api.getSettings).mockRejectedValue(new Error('offline'));
    await open();
    await waitForTitle('Início');
    expect(router.path).toBe('/');
  });
});

describe('leaving the welcome', () => {
  it('skips from any step, once and for all', async () => {
    await open();
    await waitForTitle(START);
    await press(PASTE);
    await waitForTitle(IMPORT);
    await press('Pular as boas-vindas');
    await waitForTitle('Início');
    expect(api.updateSettings).toHaveBeenCalledExactlyOnceWith({ welcomeSeen: true });

    await unmount(app!);
    await open();
    await waitForTitle('Início');
  });

  it('goes on when the server cannot record it, and does not come back in this visit', async () => {
    vi.mocked(api.updateSettings).mockRejectedValue(new Error('offline'));
    await open();
    await waitForTitle(START);
    await press('Pular as boas-vindas');
    await waitForTitle('Início');
    await router.navigate('/profile');
    await waitForTitle('Perfil mestre');
    await router.navigate('/');
    await waitForTitle('Início');
    expect(router.path).toBe('/');
    expect(text()).not.toContain('offline');
  });

  it('goes back to the first screen with the browser and with "Voltar"', async () => {
    await open();
    await waitForTitle(START);
    await press(PASTE);
    await waitForTitle(IMPORT);
    window.history.back();
    await waitForTitle(START);
    await press(PASTE);
    await waitForTitle(IMPORT);
    await press('Voltar');
    await waitForTitle(START);
    expect(router.path).toBe('/welcome');
  });
});

describe('going back after a reload', () => {
  it('leaves each step in the history once', async () => {
    await open();
    await waitForTitle(START);
    await press(PASTE);
    await waitForTitle(IMPORT);
    await reload();
    await waitForTitle(IMPORT);
    await press('Voltar');
    await waitForTitle(START);
  });

  it('goes to the first screen when the address was opened by hand', async () => {
    await open('/welcome/paste');
    await waitForTitle(IMPORT);
    await press('Voltar');
    await waitForTitle(START);
  });

  it.each(['/welcome/start', '/welcome/profile'])(
    'still opens the old address %s',
    async (path) => {
      await open(path);
      await waitForTitle(START);
      expect(field('welcome-name')).not.toBeNull();
    }
  );
});

describe('the page beside the form', () => {
  it('follows what is typed, and keeps it through a look at the import', async () => {
    await open('/welcome');
    await waitForTitle(START);
    expect(page()).toContain('Seu nome');
    await type('welcome-name', 'Ana Souza');
    await type('welcome-role', 'Analista de dados');
    expect(page()).toContain('Ana Souza');
    expect(page()).toContain('Analista de dados');
    expect(api.updateProfile).not.toHaveBeenCalled();

    const ask = vi.spyOn(confirmDialog, 'ask');
    await press(PASTE);
    await waitForTitle(IMPORT);
    expect(page()).toContain('Ana Souza');
    await press('Voltar');
    await waitForTitle(START);
    expect(field('welcome-name').value).toBe('Ana Souza');
    expect(ask).not.toHaveBeenCalled();

    ask.mockResolvedValue(false);
    await press('Pular as boas-vindas');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(router.path).toBe('/welcome');
  });

  it('opens the part of the import that is clicked, and shows what is corrected', async () => {
    vi.spyOn(api, 'draftProfileImport').mockResolvedValue(buildDraft());
    const save = vi.spyOn(api, 'saveProfileImport');
    await open('/welcome/paste');
    await waitForTitle(IMPORT);
    await type('cv-import-text', SOURCE_TEXT);
    await press('Organizar meu currículo');
    await vi.waitFor(() => expect(text()).toContain('0 de 4 partes conferidas'));
    expect(page()).toContain('Acme Tech');
    await press('Está certo');
    expect(text()).toContain('1 de 4 partes conferidas');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Acme Tech');

    document.querySelector<HTMLElement>('[data-preview-part="languages"]')!.click();
    await settle();
    const language = [...document.querySelectorAll('input')].find(
      ({ value }) => value === 'Inglês'
    )!;
    language.value = 'Espanhol';
    language.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(page()).toContain('Espanhol');
    expect(page()).not.toContain('Inglês');
    expect(save).not.toHaveBeenCalled();
  });
});

describe('leaving while the name is being saved', () => {
  const STILL_SAVING = 'Ainda estamos salvando';
  let save: ReturnType<typeof pending<FullProfile>>;

  async function saveSlowly() {
    save = pending<FullProfile>();
    vi.mocked(api.updateProfile).mockReturnValue(save.promise);
    await open('/welcome');
    await waitForTitle(START);
    await type('welcome-name', 'Ana Souza');
    await press('Salvar e continuar');
  }
  const saved = () => {
    profile = { ...profile, basics: { ...profile.basics, fullName: 'Ana Souza' } };
    save.resolve(profile);
  };

  it.each([
    ['Pular', () => press('Pular as boas-vindas'), '/', 'Início'],
    ['the import', () => press(PASTE), '/welcome/paste', IMPORT]
  ] as const)('stays where %s led when the save ends later', async (_way, leave, path, heading) => {
    await saveSlowly();
    await leave();
    await vi.waitFor(() => expect(button(/^Sair/)).toBeDefined());
    expect.soft(text()).toContain(STILL_SAVING);
    await press(/^Sair/);
    await waitForTitle(heading);
    saved();
    await settle();
    await settle();
    expect(router.path).toBe(path);
    expect(title()).toBe(heading);
    expect(appState.profile?.basics.fullName).toBe('Ana Souza');
  });

  it('answers the question by itself when the save ends first', async () => {
    await saveSlowly();
    await press('Pular as boas-vindas');
    await vi.waitFor(() => expect(text()).toContain(STILL_SAVING));
    saved();
    await waitForTitle('Início');
    expect(router.path).toBe('/');
    expect(text()).not.toContain(STILL_SAVING);
  });

  it('stays to show why it was not saved', async () => {
    await saveSlowly();
    await press('Pular as boas-vindas');
    await vi.waitFor(() => expect(text()).toContain(STILL_SAVING));
    save.reject(new ApiError('Servidor fora do ar.', 500));
    await vi.waitFor(() => expect(text()).toContain('Servidor fora do ar.'));
    await vi.waitFor(() => expect(text()).not.toContain(STILL_SAVING));
    expect(router.path).toBe('/welcome');
    expect(field('welcome-name').value).toBe('Ana Souza');
  });
});

describe('the ways to start', () => {
  it('saves only a name and a role when starting from zero', async () => {
    await open('/welcome');
    await waitForTitle(START);
    expect(text()).not.toContain('Se ficar em branco');
    await press('Salvar e continuar');
    expect(text()).toContain('Escreva seu nome para continuar.');
    expect(document.activeElement).toBe(field('welcome-name'));
    expect(api.updateProfile).not.toHaveBeenCalled();

    await type('welcome-name', ' Ana Souza ');
    await type('welcome-role', 'Analista de dados');
    await press('Salvar e continuar');
    await waitForTitle('Bom começo, Ana.');
    expect(api.updateProfile).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        fullName: 'Ana Souza',
        headline: 'Analista de dados'
      })
    );
    expect(api.updateSettings).toHaveBeenCalledExactlyOnceWith({ welcomeSeen: true });
    expect(text()).not.toContain('Melhorar com IA');
    await press('Adicionar uma experiência');
    expect(router.path).toBe('/profile?secao=experiencias');
  });

  it('offers the name of the account, and saves it only when confirmed', async () => {
    session.user = { ...session.user!, name: 'Ana Souza' };
    await open('/welcome');
    await waitForTitle('Olá, Ana. Seu currículo começa aqui.');
    expect(field('welcome-name').value).toBe('Ana Souza');
    expect(api.updateProfile).not.toHaveBeenCalled();
    await press('Salvar e continuar');
    await waitForTitle('Bom começo, Ana.');
    expect(profile.basics.fullName).toBe('Ana Souza');
  });

  it('says why the name was not saved and lets the person try again or leave', async () => {
    vi.mocked(api.updateProfile).mockRejectedValueOnce(new ApiError('Servidor fora do ar.', 500));
    await open('/welcome');
    await waitForTitle(START);
    await type('welcome-name', 'Ana');
    await press('Salvar e continuar');
    expect(text()).toContain('Servidor fora do ar.');
    expect(field('welcome-name').value).toBe('Ana');
    expect(api.updateSettings).not.toHaveBeenCalled();
    await press('Salvar e continuar');
    await waitForTitle('Bom começo, Ana.');
  });

  it('imports a pasted CV and ends with what was saved', async () => {
    vi.spyOn(api, 'draftProfileImport').mockResolvedValue(buildDraft());
    vi.spyOn(api, 'saveProfileImport').mockImplementation(async () => {
      profile = buildFilledProfile();
      return profile;
    });
    await open('/welcome');
    await press(PASTE);
    await waitForTitle('Use o que você já tem');
    await type('cv-import-text', SOURCE_TEXT);
    await press('Organizar meu currículo');
    await vi.waitFor(() => expect(button('Salvar tudo agora')).toBeDefined());
    const ask = vi.spyOn(confirmDialog, 'ask').mockResolvedValue(false);
    await press('Pular as boas-vindas');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(router.path).toBe('/welcome/paste');
    await press('Salvar tudo agora');
    await waitForTitle('Pronto, Bruno. Já dá para criar um currículo.');
    expect(text()).toContain('1 experiência');
    expect(text()).toContain('Melhorar com IA');
    await press('Colar uma vaga');
    expect(router.path).toBe('/applications/new');
  });

  it('confirms an import that brought only a contact', async () => {
    const draft = buildDraft({ experiences: [], skillCategories: [], languages: [] });
    draft.basics = { ...draft.basics, fullName: '', headline: '' };
    vi.spyOn(api, 'draftProfileImport').mockResolvedValue(draft);
    vi.spyOn(api, 'saveProfileImport').mockImplementation(async () => {
      profile = { ...profile, basics: { ...profile.basics, email: 'bruno@exemplo.com' } };
      return profile;
    });
    await open('/welcome');
    await press(PASTE);
    await type('cv-import-text', SOURCE_TEXT);
    await press('Organizar meu currículo');
    await press('Salvar no perfil');
    await waitForTitle('Bom começo.');
    expect(router.path).toBe('/welcome/ready');
    expect(text()).toContain('Seus contatos');
    expect(text()).toContain('ainda faltam o seu nome e uma experiência ou um projeto');
    await press('Completar meus dados');
    expect(router.path).toBe('/profile');
  });

  it('offers another model when only the chosen one is out of reach', async () => {
    settings.providers = { deepseek: true, openai: false };
    await open('/welcome');
    await vi.waitFor(() => expect(text()).toContain('o modelo escolhido não está disponível'));
    expect(text()).not.toContain('ainda não está ligada');
    await press('Escolher outro modelo');
    expect(router.path).toBe('/settings/ai');
  });

  it('explains when there is no AI and still offers to start from zero', async () => {
    settings.providers = { deepseek: false, openai: false };
    await open();
    await waitForTitle(START);
    expect(text()).toContain('ela ainda não está ligada por aqui');
    expect(button('Escolher arquivo')).toBeUndefined();
    await type('welcome-name', 'Ana');
    await press('Salvar e continuar');
    await waitForTitle('Bom começo, Ana.');
  });
});

describe('opening the welcome again', () => {
  beforeEach(() => {
    settings.welcomeSeenAt = '2026-12-01T10:00:00.000Z';
    profile = buildFilledProfile();
    profile.basics.headline = 'Engenheiro de Software';
  });

  it('opens from the settings and keeps what the profile has', async () => {
    await open('/settings');
    await press('Abrir as boas-vindas');
    await waitForTitle('Olá, Bruno. Seu currículo começa aqui.');
    expect(text()).toContain('O que já está lá continua como está.');
    expect(text()).toContain('Ou confira o seu nome');
    expect(field('welcome-name').value).toBe('Bruno Castro');
    expect(label(document.getElementById('welcome-role-hint')!)).toContain(
      'Se ficar em branco, o cargo atual continua no perfil.'
    );

    // Leaving a field empty is not a way to erase what is there.
    await type('welcome-role', '');
    await press('Salvar e continuar');
    await waitForTitle(/^Pronto, Bruno/);
    expect(api.updateProfile).not.toHaveBeenCalled();
    expect(api.updateSettings).not.toHaveBeenCalled();
  });

  it('does not bring back an old value that another tab has changed', async () => {
    await open('/welcome');
    await waitForTitle(/^Olá, Bruno/);
    profile = {
      ...profile,
      basics: { ...profile.basics, fullName: 'Bruno Lima Castro', phone: '(11) 90000-0000' }
    };
    await type('welcome-role', 'Líder técnico');
    await press('Salvar e continuar');
    await waitForTitle(/^Pronto, Bruno/);
    expect(profile.basics).toMatchObject({
      fullName: 'Bruno Lima Castro',
      phone: '(11) 90000-0000',
      headline: 'Líder técnico'
    });
    expect(profile.experiences).toHaveLength(1);
  });

  it('shows the end only when there is something to show', async () => {
    profile = buildProfile();
    settings.welcomeSeenAt = null;
    await open('/welcome/ready');
    await waitForTitle(START);
    expect(api.updateSettings).not.toHaveBeenCalled();
  });

  it('tells that the profile could not be read, and tries again', async () => {
    vi.mocked(api.getProfile).mockRejectedValue(new Error('offline'));
    await open('/welcome/ready');
    await vi.waitFor(() => expect(text()).toContain('Não foi possível carregar o seu perfil.'));
    vi.mocked(api.getProfile).mockImplementation(async () => profile);
    await press('Tentar novamente');
    await waitForTitle(/^Pronto, Bruno/);
  });
});

describe('the first steps on Início', () => {
  const steps = () => document.querySelector('section[aria-labelledby="first-steps"]');
  const openInicio = async () => {
    settings.welcomeSeenAt = '2026-12-01T10:00:00.000Z';
    await open();
    await waitForTitle('Início');
    await settle();
  };

  it('follow the skipped welcome and point to the next thing to do', async () => {
    await openInicio();
    expect(label(steps()!)).toContain('0 de 4 concluídos');
    expect(steps()!.querySelectorAll('li button')).toHaveLength(1);
    await press(/^Começar ?: Coloque seu nome/);
    expect(router.path).toBe('/profile');
  });

  it('stay with an application until the first résumé exists', async () => {
    profile = buildFilledProfile();
    vi.mocked(api.listApplications).mockResolvedValue([buildApplicationDetail({ id: 'vaga' })]);
    await openInicio();
    await vi.waitFor(() => expect(label(steps()!)).toContain('3 de 4 concluídos'));
    await press(/^Continuar ?: Gere o primeiro currículo/);
    expect(router.path).toBe('/applications/vaga');
  });

  it('lead to another model when the chosen one cannot run', async () => {
    profile = buildFilledProfile();
    settings.providers = { deepseek: true, openai: false };
    await openInicio();
    expect(label(steps()!)).toContain('O modelo de IA escolhido não está disponível.');
    expect(label(steps()!)).not.toContain('Colar uma vaga');
    await press(/^Escolher outro modelo/);
    expect(router.path).toBe('/settings/ai');
  });

  it('say so, with no button, when the server has no AI', async () => {
    profile = buildFilledProfile();
    settings.providers = { deepseek: false, openai: false };
    await openInicio();
    expect(label(steps()!)).toContain('A IA ainda não está ligada por aqui.');
    expect(steps()!.querySelectorAll('li button')).toHaveLength(0);
  });

  it('are gone when everything is done', async () => {
    profile = buildFilledProfile();
    vi.mocked(api.listApplications).mockResolvedValue([
      buildApplicationDetail({ status: 'generated' })
    ]);
    await openInicio();
    await vi.waitFor(() => expect(text()).toContain('Próximas ações'));
    expect(steps()).toBeNull();
  });

  it('leave for good when dismissed, and for this visit when that cannot be saved', async () => {
    await openInicio();
    vi.mocked(api.updateSettings).mockRejectedValueOnce(new Error('offline'));
    await press('Dispensar os primeiros passos');
    expect(steps()).toBeNull();
    expect(document.activeElement?.tagName).toBe('MAIN');
    await router.navigate('/profile');
    await waitForTitle('Perfil mestre');
    await router.navigate('/');
    await waitForTitle('Início');
    await settle();
    expect(steps()).toBeNull();

    // Not saved, so the next visit shows them again.
    await unmount(app!);
    appState.settings = null;
    await openInicio();
    await vi.waitFor(() => expect(steps()).not.toBeNull());
    await press('Dispensar os primeiros passos');
    expect(settings.firstStepsDismissedAt).not.toBeNull();
    await unmount(app!);
    appState.settings = null;
    await openInicio();
    expect(steps()).toBeNull();
  });
});
