// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { api } from '../../lib/api/index.js';
import LoginPage from '../../pages/LoginPage.svelte';

let page: ReturnType<typeof mount> | null = null;

async function open() {
  if (page) await unmount(page);
  document.body.innerHTML = '';
  page = mount(LoginPage, { target: document.body });
  flushSync();
}

const button = (label: string) =>
  [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);

beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  document.elementFromPoint ??= () => null;
  sessionStorage.clear();
  vi.spyOn(api, 'getSignInOptions').mockResolvedValue({ google: true });
  vi.spyOn(api, 'sendSignInCode').mockResolvedValue({});
});

afterEach(async () => {
  if (page) await unmount(page);
  page = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function askForCode() {
  await open();
  const field = document.querySelector<HTMLInputElement>('#login-email')!;
  field.value = 'bruno@exemplo.com';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
  button('Receber código por e-mail')!.click();
  await vi.waitFor(() => expect(document.body.textContent).toContain('Digite o código'));
}

it('says what is missing next to the field instead of locking the button', async () => {
  await open();
  const press = (label: string) => {
    button(label)!.click();
    flushSync();
    return document.querySelector('[role="alert"]')?.textContent?.trim();
  };
  const type = (value: string) => {
    const field = document.querySelector<HTMLInputElement>('#login-email')!;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
  };
  expect(press('Receber código por e-mail')).toBe('Digite seu e-mail para receber o código.');
  expect(document.activeElement?.id).toBe('login-email');
  type('bruno@');
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(press('Receber código por e-mail')).toContain('parece incompleto');
  expect(api.sendSignInCode).not.toHaveBeenCalled();

  await askForCode();
  await vi.waitFor(() => expect(button('Entrar')!.disabled).toBe(false));
  expect(press('Entrar')).toBe('Digite os 6 números do código.');
  expect(document.activeElement?.id).toBe('login-code');
});

it('still asks for the code after a phone reloaded the page', async () => {
  await askForCode();
  await open();
  expect(document.body.textContent).toContain('Digite o código');
  expect(document.body.textContent).toContain('bruno@exemplo.com');

  button('Trocar e-mail')!.click();
  await open();
  expect(document.querySelector('#login-email')).not.toBeNull();
});

it('asks for the email again when the code no longer works', async () => {
  await askForCode();
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 6 * 60_000 });
  await open();
  expect(document.querySelector('#login-email')).not.toBeNull();
});
