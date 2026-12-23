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
