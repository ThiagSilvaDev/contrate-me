// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CvImport from '../../../features/profile/import/CvImport.svelte';
import type { FullProfile } from '@vitfolio/shared';
import { ApiError } from '../../../lib/api/http.js';
import { api } from '../../../lib/api/index.js';
import { appState } from '../../../lib/app-state.svelte.js';
import { confirmDialog } from '../../../lib/confirm.svelte.js';
import { router } from '../../../lib/router.svelte.js';
import { buildDraft, buildFilledProfile, buildProfile, SOURCE_TEXT } from './import-fixtures.js';

let component: ReturnType<typeof mount> | null = null;
const onDone = vi.fn();
const onCancel = vi.fn();

const button = (text: string) => {
  const found = [...document.querySelectorAll('button')].find(
    (element) => element.textContent?.trim() === text
  );
  if (!found) throw new Error(`Button "${text}" not found`);
  return found;
};
const field = (id: string) =>
  document.getElementById(`cv-import-${id}`) as HTMLInputElement | HTMLTextAreaElement;
const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await tick();
  }
  flushSync();
};
const press = async (text: string) => {
  button(text).click();
  await settle();
};
async function type(id: string, value: string) {
  const input = field(id);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}
async function openReview() {
  await press('Colar o texto');
  await type('text', SOURCE_TEXT);
  await press('Organizar meu currículo');
}

beforeEach(() => {
  vi.spyOn(api, 'getProfile').mockResolvedValue(buildProfile());
  vi.spyOn(api, 'draftProfileImport').mockResolvedValue(buildDraft());
  component = mount(CvImport, { target: document.body, props: { onDone, onCancel } });
  flushSync();
});

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  onDone.mockReset();
  onCancel.mockReset();
});

describe('CvImport on the screen', () => {
  it('imports a pasted text, edited in the review', async () => {
    const saved = buildFilledProfile();
    const save = vi.spyOn(api, 'saveProfileImport').mockResolvedValue(saved);
    await openReview();
    expect(document.activeElement?.textContent?.trim()).toBe('Confira o que encontramos');
    expect(document.body.textContent).toContain('Não está no currículo: 87%');
    expect(document.body.textContent).toContain(
      'Não encontramos projetos, formação e certificações'
    );

    await type('experiences-0.bullets.1', 'Aumentou as vendas.');
    expect(document.body.textContent).not.toContain('Não está no currículo');
    await press('Salvar no perfil');
    expect(save.mock.calls[0]![0].experiences[0]!.bullets).toEqual([
      'Reduziu o tempo de resposta em 40%.',
      'Aumentou as vendas.'
    ]);
    expect(onDone).toHaveBeenCalledWith(saved);
    expect(appState.profile).toEqual(saved);
  });

  it('shows a missing date next to its field and puts the focus on it', async () => {
    const draft = buildDraft();
    draft.experiences[0]!.startDate = '';
    vi.mocked(api.draftProfileImport).mockResolvedValue(draft);
    await openReview();
    const date = field('experiences-0.startDate');
    expect(date.getAttribute('aria-invalid')).toBe('true');
    const notes = document.getElementById(date.getAttribute('aria-describedby')!);
    expect(notes?.textContent).toContain('Informe quando começou');
    await press('Salvar no perfil');
    expect(document.activeElement).toBe(date);
    await type('experiences-0.startDate', '2021');
    expect(date.getAttribute('aria-invalid')).toBeNull();
  });

  it('says what to check in an item, until the person changes it', async () => {
    const draft = buildDraft();
    const [job] = draft.experiences;
    job!.unverified = ['startDate', 'isCurrent'];
    job!.bullets[0]!.elsewhere = ['40%'];
    vi.mocked(api.draftProfileImport).mockResolvedValue(draft);
    await openReview();
    const notesOf = (element: Element) =>
      document.getElementById(element.getAttribute('aria-describedby') ?? '')?.textContent ?? '';
    const current = [...document.querySelectorAll('label')]
      .find((label) => label.textContent?.includes('Trabalho aqui atualmente'))!
      .querySelector('[role="checkbox"]') as HTMLElement;
    expect(notesOf(field('experiences-0.startDate'))).toContain('nesta parte do currículo');
    expect(notesOf(current)).toContain('que isso continua');
    expect(notesOf(field('experiences-0.bullets.0'))).toContain('em outra parte do currículo: 40%');

    await type('experiences-0.startDate', '03/2021');
    await type('experiences-0.bullets.0', 'Reduziu o tempo de resposta.');
    current.click();
    await settle();
    expect(field('experiences-0.startDate').getAttribute('aria-describedby')).toBeNull();
    expect(field('experiences-0.bullets.0').getAttribute('aria-describedby')).toBeNull();
    expect(current.getAttribute('aria-describedby')).toBeNull();
  });

  it('leaves repeated items out, folded, until the person includes them', async () => {
    vi.mocked(api.getProfile).mockResolvedValue(buildFilledProfile());
    await openReview();
    const include = document.getElementById('cv-import-experiences-0')!;
    expect(include.getAttribute('aria-checked')).toBe('false');
    expect(document.body.textContent).toContain('Já está no perfil');
    expect(document.body.textContent).toContain('só o tópico que falta será adicionado');
    expect(field('experiences-0.role')).toBeNull();
    include.click();
    await settle();
    expect(field('experiences-0.role').value).toBe('Engenheiro de Software');
  });

  it('asks before losing a review, and only then', async () => {
    const ask = vi.spyOn(confirmDialog, 'ask').mockResolvedValueOnce(false);
    await openReview();
    await press('Cancelar');
    expect(onCancel).not.toHaveBeenCalled();
    ask.mockResolvedValueOnce(true);
    await press('Cancelar');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain('Acme Tech');
    await press('Cancelar');
    expect(ask).toHaveBeenCalledTimes(2);
  });

  describe('while it is saving', () => {
    let finish: { resolve: (profile: FullProfile) => void; reject: (err: Error) => void };

    beforeEach(async () => {
      vi.spyOn(api, 'saveProfileImport').mockImplementation(
        () => new Promise((resolve, reject) => (finish = { resolve, reject }))
      );
      await openReview();
      await press('Salvar no perfil');
    });
    afterEach(() => confirmDialog.cancel());

    it('says that leaving does not undo it, and does not bring the person back', async () => {
      const leaving = router.canLeave();
      await settle();
      expect(confirmDialog.current?.message).toContain('mesmo assim');
      confirmDialog.confirm();
      expect(await leaving).toBe(true);
      await unmount(component!);
      component = null;

      const saved = buildFilledProfile();
      finish.resolve(saved);
      await settle();
      expect(appState.profile).toEqual(saved);
      expect(onDone).not.toHaveBeenCalled();
    });

    it('lets the person go as soon as it ends', async () => {
      const leaving = router.canLeave();
      await settle();
      finish.resolve(buildFilledProfile());
      expect(await leaving).toBe(true);
      expect(confirmDialog.current).toBeNull();
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    it('stays to show what went wrong', async () => {
      const leaving = router.canLeave();
      await settle();
      finish.reject(new ApiError('Sem conexão.', 0));
      expect(await leaving).toBe(false);
      await settle();
      expect(document.body.textContent).toContain('Sem conexão.');
    });
  });

  it('saves only through its button, not from the source text or a field', async () => {
    const save = vi.spyOn(api, 'saveProfileImport').mockResolvedValue(buildProfile());
    await openReview();
    await press('Ver texto do currículo');
    expect(document.body.textContent).toContain('bruno@exemplo.com');
    expect(field('experiences-0.role').closest('form')).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it('has one main button in each step', async () => {
    const primary = () =>
      [...document.querySelectorAll('button')]
        .filter((element) => /\bbg-primary\b/.test(element.className))
        .filter((element) => element.getAttribute('role') !== 'checkbox')
        .map((element) => element.textContent?.trim());
    expect(primary()).toEqual(['Escolher arquivo']);
    await openReview();
    expect(primary()).toEqual(['Salvar no perfil']);
  });
});
