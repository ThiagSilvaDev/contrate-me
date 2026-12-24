// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import type { BulletSuggestions, Project, SettingsResponse } from '@vitfolio/shared';
import AddProfileItemModal from '../../features/profile/modals/AddProfileItemModal.svelte';
import {
  createItemEditor,
  editItem,
  type ItemEditor
} from '../../features/profile/state/actions.js';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';

let component: ReturnType<typeof mount> | null = null;

// jsdom has no element animations, which the dialogs wait for when they close.
beforeEach(() => {
  Element.prototype.getAnimations ??= () => [];
});

afterEach(() => {
  if (component) void unmount(component);
  component = null;
  appState.settings = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function settle() {
  for (let i = 0; i < 5; i++) await tick();
  flushSync();
}

const label = (item: Element) =>
  (item.getAttribute('aria-label') ?? item.textContent ?? '').replace(/\s+/g, ' ').trim();
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((item) => label(item) === name);
const press = async (name: string) => {
  expect(button(name), name).toBeDefined();
  button(name)!.click();
  await settle();
};
const field = (name: string) => {
  const text = [...document.querySelectorAll('label')].find((item) => label(item).startsWith(name));
  return document.getElementById(text!.htmlFor) as HTMLTextAreaElement;
};
const type = async (target: HTMLTextAreaElement, text: string) => {
  target.value = text;
  target.dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
};
const pageText = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');

const open = async (editor: ItemEditor) => {
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  const props = $state({
    editor,
    submitting: false,
    otherSkillCategories: [],
    onClose,
    onSubmit
  });
  component = mount(AddProfileItemModal, { target: document.body, props });
  await settle();
  return {
    onSubmit,
    onClose,
    bullets: () =>
      (props.editor.draft as { bullets: Array<{ content: string }> }).bullets.map(
        ({ content }) => content
      )
  };
};

const suggestions: BulletSuggestions = {
  suggestions: [
    { bulletKey: 'b1', text: 'Criou a loja virtual.', reason: 'Começa com uma ação.' },
    { text: 'Atendeu os pedidos do bairro.', reason: '' }
  ],
  questions: [{ question: 'Quem usava a loja?', why: 'Mostra o alcance.' }]
};

const project: Project = {
  id: 'p1',
  profileId: 'me',
  name: 'Loja',
  roleOrContext: 'Projeto pessoal',
  url: 'https://loja.example',
  repoUrl: '',
  techStack: ['Svelte', 'Node.js'],
  startDate: '2024',
  endDate: '',
  isCurrent: true,
  sortOrder: 0,
  bullets: [{ id: 'x1', projectId: 'p1', content: 'Fiz a loja.', sortOrder: 0 }]
};

describe('"Melhorar com IA" in the editors', () => {
  it('improves the bullets of a saved project in its draft only', async () => {
    const improve = vi.spyOn(api, 'improveBullets').mockResolvedValue(suggestions);
    const { bullets, onSubmit, onClose } = await open(editItem({ type: 'project', item: project }));
    await press('Melhorar com IA');
    await press('Sugerir melhorias');
    expect(improve.mock.calls[0]![0].record).toEqual({
      kind: 'project',
      name: 'Loja',
      roleOrContext: 'Projeto pessoal',
      techStack: ['Svelte', 'Node.js'],
      startDate: '2024',
      endDate: '',
      isCurrent: true,
      bullets: [{ key: 'b1', content: 'Fiz a loja.' }]
    });
    for (const text of ['Fiz a loja.', 'Começa com uma ação.', 'Quem usava a loja?']) {
      expect(pageText()).toContain(text);
    }
    expect(bullets()).toEqual(['Fiz a loja.']);

    await type(field('Sugestão'), 'Criou a loja virtual do bairro.');
    await press('Usar sugestão 1');
    expect(bullets()).toEqual(['Criou a loja virtual do bairro.']);
    await press('Usar a sugestão');
    expect(bullets()).toEqual(['Criou a loja virtual do bairro.', 'Atendeu os pedidos do bairro.']);
    await press('Voltar ao editor');
    await vi.waitFor(() => expect(button('Voltar ao editor')).toBeUndefined());
    expect(button('Melhorar com IA')).toBeDefined();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('writes the first bullets of a new experience, starting on its blank row', async () => {
    vi.spyOn(api, 'improveBullets').mockResolvedValue({
      suggestions: [
        { text: 'Fechou o caixa.', reason: '' },
        { text: 'Organizou o estoque.', reason: '' }
      ],
      questions: []
    });
    const { bullets } = await open(createItemEditor('experience'));
    await press('Melhorar com IA');
    await press('Sugerir melhorias');
    expect(api.improveBullets).not.toHaveBeenCalled();
    const notes = field('Conte com suas palavras');
    expect(notes.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(notes);

    await type(notes, 'fechava o caixa e cuidava do estoque');
    await press('Sugerir melhorias');
    await press('Usar todas (2)');
    expect(bullets()).toEqual(['Fechou o caixa.', 'Organizou o estoque.']);
    expect(pageText()).toContain('As 2 mudanças já estão no editor.');
  });

  it('can be stopped, and gives up when the editor goes away', async () => {
    const improve = vi
      .spyOn(api, 'improveBullets')
      .mockImplementation(() => new Promise<BulletSuggestions>(() => {}));
    await open(editItem({ type: 'project', item: project }));
    await press('Melhorar com IA');
    await press('Sugerir melhorias');
    expect(document.querySelector('[role="status"]')?.textContent).toContain('escrevendo');
    await press('Parar');
    expect(improve.mock.calls[0]![1]!.aborted).toBe(true);

    await press('Sugerir melhorias');
    expect(improve.mock.calls[1]![1]!.aborted).toBe(false);
    void unmount(component!);
    component = null;
    await settle();
    expect(improve.mock.calls[1]![1]!.aborted).toBe(true);
  });

  it('is disabled with the reason when no AI is configured', async () => {
    appState.settings = {
      defaultModel: 'deepseek-flash',
      providers: { deepseek: false, openai: false }
    } as SettingsResponse;
    await open(createItemEditor('project'));
    const help = button('Melhorar com IA')!;
    expect(help.disabled).toBe(true);
    expect(document.getElementById(help.getAttribute('aria-describedby')!)?.textContent).toContain(
      'Falta a chave da API'
    );
  });
});
