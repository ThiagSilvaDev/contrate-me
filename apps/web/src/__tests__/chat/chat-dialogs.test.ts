// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import type { ChatCheckpoint, ChatCompareResult } from '@contrate-me/shared';
import EditJobDialog from '../../features/chat/dialogs/EditJobDialog.svelte';
import VersionCompareDialog from '../../features/chat/dialogs/VersionCompareDialog.svelte';
import { stepVersion } from '../../features/chat/dialogs/version-compare.js';
import { api } from '../../lib/api/index.js';

let component: ReturnType<typeof mount> | null = null;

// jsdom has no element animations, which the dialogs wait for when they close.
beforeEach(() => {
  Element.prototype.getAnimations ??= () => [];
});

afterEach(() => {
  if (component) void unmount(component);
  component = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function settle() {
  for (let i = 0; i < 5; i++) await tick();
  flushSync();
}

const pageText = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent ?? '').trim() === name
  )!;

const checkpoint = (id: string): ChatCheckpoint => ({
  id,
  applicationId: 'app',
  messageId: null,
  origin: 'ai',
  label: `Versão ${id}`,
  changeCount: 1,
  createdAt: '2026-12-15T10:00:00.000Z'
});
const checkpoints = ['a', 'b', 'c', 'd'].map(checkpoint);

const result = (after: string): ChatCompareResult => ({
  changes: [{ itemId: 'x', scope: 'selection', label: 'Idiomas', before: '', after, reason: '' }]
});

describe('stepVersion', () => {
  it('steps through the versions, skipping the one compared with', () => {
    expect(stepVersion(checkpoints, 'a', 'b', 1)).toBe('c');
    expect(stepVersion(checkpoints, 'c', 'b', -1)).toBe('a');
    expect(stepVersion(checkpoints, 'c', 'd', 1)).toBeNull();
    expect(stepVersion(checkpoints, 'gone', 'd', 1)).toBeNull();
  });
});

describe('VersionCompareDialog', () => {
  const open = () => {
    component = mount(VersionCompareDialog, {
      target: document.body,
      props: { open: true, applicationId: 'app', checkpoints, fromId: 'b' }
    });
  };

  it('compares with the current version and ignores an outdated answer', async () => {
    const answers: Record<string, (value: ChatCompareResult) => void> = {};
    const compare = vi
      .spyOn(api, 'compareVersions')
      .mockImplementation((_, from) => new Promise((resolve) => (answers[from] = resolve)));
    open();
    await settle();
    expect(compare).toHaveBeenLastCalledWith('app', 'b', 'd');

    button('Versão anterior').click();
    await settle();
    expect(compare).toHaveBeenLastCalledWith('app', 'a', 'd');

    answers.a!(result('Resposta nova'));
    await settle();
    answers.b!(result('Resposta antiga'));
    await settle();
    expect(pageText()).toContain('Resposta nova');
    expect(pageText()).not.toContain('Resposta antiga');
  });

  it('offers to try again after a failure, and says when nothing differs', async () => {
    const compare = vi
      .spyOn(api, 'compareVersions')
      .mockRejectedValueOnce(new Error('Falhou.'))
      .mockResolvedValueOnce({ changes: [] });
    open();
    await settle();
    expect(pageText()).toContain('Falhou.');
    button('Tentar novamente').click();
    await settle();
    expect(compare).toHaveBeenCalledTimes(2);
    expect(pageText()).toContain('As duas versões são iguais.');
  });
});

describe('EditJobDialog', () => {
  it('saves only a changed text of a valid length', async () => {
    const onSave = vi.fn();
    component = mount(EditJobDialog, {
      target: document.body,
      props: { open: true, jobText: 'Vaga de desenvolvimento. '.repeat(4), hasPlan: true, onSave }
    });
    await settle();
    const field = document.querySelector('textarea')!;
    const save = button('Salvar e analisar de novo');
    const type = async (value: string) => {
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    };

    expect(pageText()).toContain('O currículo atual não muda.');
    expect(save.disabled).toBe(true);
    await type('curto');
    expect(save.disabled).toBe(true);
    expect(pageText()).toContain('Cole pelo menos 40 caracteres');
    await type('x'.repeat(20_001));
    expect(save.disabled).toBe(true);
    expect(pageText()).toContain('o limite é 20.000');
    await type(`  ${'Vaga nova. '.repeat(10)}`);
    expect(save.disabled).toBe(false);
    save.click();
    expect(onSave).toHaveBeenCalledWith('Vaga nova. '.repeat(10).trim());
  });
});
