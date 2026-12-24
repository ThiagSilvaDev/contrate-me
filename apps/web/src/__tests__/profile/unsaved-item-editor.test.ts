// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import type { FullProfile } from '@vitfolio/shared';
import App from '../../App.svelte';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import { confirmDialog } from '../../lib/confirm.svelte.js';
import { router } from '../../lib/router.svelte.js';

const period = { startDate: '2022', endDate: '', isCurrent: true, sortOrder: 0 };
const profile = {
  basics: {
    id: 'me',
    fullName: 'Ana Costa',
    headline: '',
    email: '',
    phone: '',
    location: '',
    websiteUrl: '',
    linkedinUrl: '',
    githubUrl: '',
    summary: '',
    updatedAt: '2026-12-01T10:00:00.000Z'
  },
  experiences: [
    {
      ...period,
      id: 'e1',
      profileId: 'me',
      company: 'Padaria Sol',
      role: 'Caixa',
      subtitle: '',
      bullets: [{ id: 'b1', experienceId: 'e1', content: 'Fazia o caixa.', sortOrder: 0 }]
    }
  ],
  projects: [
    {
      ...period,
      id: 'p1',
      profileId: 'me',
      name: 'Loja',
      roleOrContext: '',
      url: '',
      repoUrl: '',
      techStack: [],
      bullets: [{ id: 'b2', projectId: 'p1', content: 'Fiz a loja.', sortOrder: 0 }]
    }
  ],
  educations: [],
  skillCategories: [],
  certifications: [],
  languages: []
} as unknown as FullProfile;

let app: ReturnType<typeof mount> | null = null;

beforeEach(() => {
  // jsdom has no element animations, which the dialogs wait for when they close.
  Element.prototype.getAnimations ??= () => [];
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.PointerEvent ??= class extends MouseEvent {} as typeof PointerEvent;
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  window.matchMedia ??= (query) =>
    ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as never;
  vi.spyOn(api, 'getProfile').mockResolvedValue(profile);
  vi.spyOn(api, 'listApplications').mockResolvedValue([]);
  // The settings and the health check do not matter here.
  vi.spyOn(api, 'getSettings').mockReturnValue(new Promise(() => {}));
  vi.spyOn(api, 'getHealth').mockReturnValue(new Promise(() => {}));
});

afterEach(async () => {
  confirmDialog.cancel();
  if (app) void unmount(app);
  app = null;
  await settle();
  appState.profile = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function settle() {
  for (let i = 0; i < 5; i++) await tick();
  // Dialogs react to a press outside after a short delay.
  await new Promise((resolve) => setTimeout(resolve, 30));
  flushSync();
}

const label = (item: Element) =>
  (item.getAttribute('aria-label') ?? item.textContent ?? '').replace(/\s+/g, ' ').trim();
const button = (name: string | RegExp) =>
  [...document.querySelectorAll('button')]
    .reverse()
    .find((item) => (typeof name === 'string' ? label(item) === name : name.test(label(item))));
const press = async (name: string | RegExp) => {
  expect(button(name), String(name)).toBeDefined();
  button(name)!.click();
  await settle();
};
const editor = () => document.getElementById('add-item-modal-title');
/** Whether the editor is on screen and not only waiting to leave the page. */
const editorIsOpen = () =>
  editor()?.closest('[role="dialog"]')?.getAttribute('data-state') === 'open';

const FORMS = {
  'a new experience': ['experiencias', /^Adicionar experiência/],
  'a saved experience': ['experiencias', /^Editar/],
  'a new project': ['projetos', /^Adicionar projeto/],
  'a saved project': ['projetos', /^Editar/]
} as const;
type Form = keyof typeof FORMS;

async function openEditor(form: Form) {
  const [section, open] = FORMS[form];
  await router.navigate(`/profile?secao=${section}`);
  app = mount(App, { target: document.body });
  // The page is loaded when it is first shown.
  await vi.waitFor(() => expect(button(open)).toBeDefined(), { timeout: 5000 });
  await press(open);
  expect(editorIsOpen()).toBe(true);
}

const LEAVE = {
  Escape: () =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    ),
  'a press outside': () => {
    const overlay = document.querySelector('[data-slot="dialog-overlay"]')!;
    // Away from 0,0, where jsdom places every element.
    const at = { bubbles: true, cancelable: true, button: 0, clientX: 5, clientY: 5 };
    for (const type of ['pointerdown', 'pointerup', 'click']) {
      overlay.dispatchEvent(new PointerEvent(type, at));
    }
  },
  X: () => button('Fechar modal')!.click(),
  Cancelar: () => button('Cancelar')!.click()
};
type Way = keyof typeof LEAVE;
const ways = Object.keys(LEAVE) as Way[];
const everyWay = (Object.keys(FORMS) as Form[]).flatMap((form) =>
  ways.map((way) => [form, way] as const)
);

const notesField = () => document.querySelector<HTMLTextAreaElement>('textarea[id$="-notes"]')!;
async function typeNotes() {
  await press('Melhorar com IA');
  notesField().value = 'cuidava do estoque';
  notesField().dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}
async function acceptSuggestion() {
  vi.spyOn(api, 'improveBullets').mockResolvedValue({
    suggestions: [{ text: 'Organizou o estoque.', reason: '' }],
    questions: []
  });
  await typeNotes();
  await press('Sugerir melhorias');
  await press('Usar a sugestão');
}

describe('closing an item editor', () => {
  it('shows the question above the editor, not behind it', async () => {
    await openEditor('a new experience');
    await acceptSuggestion();
    await press('Voltar ao editor');
    LEAVE.X();
    await settle();
    const layer = (selector: string) =>
      Number(/(?:^|\s)z-(\d+)/.exec(document.querySelector(selector)!.className)![1]);
    expect(layer('[role="alertdialog"]')).toBeGreaterThan(layer('[role="dialog"]'));
    expect(layer('[data-slot="alert-dialog-overlay"]')).toBeGreaterThan(layer('[role="dialog"]'));
  });

  it.each(everyWay)('%s, by %s: closes at once when nothing changed', async (form, way) => {
    await openEditor(form);
    LEAVE[way]();
    await settle();
    expect(confirmDialog.current).toBeNull();
    expect(editorIsOpen()).toBe(false);
  });

  it.each(everyWay)('%s, by %s: asks before losing an accepted suggestion', async (form, way) => {
    await openEditor(form);
    await acceptSuggestion();
    await press('Voltar ao editor');
    LEAVE[way]();
    await settle();
    expect(confirmDialog.current?.title).toBe('Descartar alterações?');

    confirmDialog.cancel();
    await settle();
    expect(editorIsOpen()).toBe(true);
    expect([...document.querySelectorAll('textarea')].map(({ value }) => value)).toContain(
      'Organizou o estoque.'
    );
  });

  it.each(everyWay)('%s, by %s: asks before losing the typed notes', async (form, way) => {
    await openEditor(form);
    await typeNotes();
    await press('Voltar ao editor');
    LEAVE[way]();
    await settle();
    expect(confirmDialog.current?.title).toBe('Descartar alterações?');

    confirmDialog.cancel();
    await settle();
    expect(editorIsOpen()).toBe(true);
    await press('Melhorar com IA');
    expect(notesField().value).toBe('cuidava do estoque');
  });
});
