// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import { DEFAULT_MODEL_CHOICE, type FullProfile, type SettingsResponse } from '@vitfolio/shared';
import { api, ApiError } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import { router } from '../../lib/router.svelte.js';
import ApplicationChatPage from '../../pages/ApplicationChatPage.svelte';
import { buildFilledProfile, buildProfile } from '../profile/import/import-fixtures.js';
import { stubScreen } from '../screen.js';
import { stubMenuApis } from '../select-option.js';

// What a new application asks for before it can start.

const JOB = 'Vaga de desenvolvimento com TypeScript e Node.js.';
const LINK = 'https://www.linkedin.com/jobs/view/4012345678';

let component: ReturnType<typeof mount> | null = null;

function useProfile(profile: FullProfile) {
  appState.profile = profile;
  vi.spyOn(appState, 'loadProfile').mockResolvedValue(profile);
}

beforeEach(() => {
  stubScreen();
  stubMenuApis();
  localStorage.clear();
  sessionStorage.clear();
  useProfile(buildFilledProfile());
  vi.spyOn(appState, 'loadSettings').mockResolvedValue({
    defaultModel: DEFAULT_MODEL_CHOICE.model,
    defaultReasoning: DEFAULT_MODEL_CHOICE.reasoning
  } as SettingsResponse);
  vi.spyOn(appState, 'loadApplications').mockResolvedValue();
  vi.spyOn(appState, 'missingKeys').mockReturnValue([]);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);
});

afterEach(async () => {
  await close();
  appState.profile = null;
  vi.restoreAllMocks();
});

async function settle() {
  for (let i = 0; i < 5; i++) {
    await tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  flushSync();
}

async function open() {
  component = mount(ApplicationChatPage, {
    target: document.body,
    props: { applicationId: null }
  });
  await settle();
}

async function close() {
  if (component) await unmount(component);
  component = null;
  document.body.innerHTML = '';
}

const jobField = () => document.querySelector<HTMLTextAreaElement>('textarea')!;

async function type(text: string) {
  jobField().value = text;
  jobField().dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}

async function send() {
  document.querySelector<HTMLButtonElement>('button[aria-label="Enviar"]')!.click();
  await settle();
}

describe('The job of a new application', () => {
  it('is checked before it is sent, with the reason next to the field', async () => {
    const startChat = vi.spyOn(api, 'startChat').mockRejectedValue(new ApiError('Sem saldo', 402));
    await open();
    await type(LINK);
    await send();
    expect(startChat).not.toHaveBeenCalled();
    const problem = document.getElementById(jobField().getAttribute('aria-describedby')!)!;
    expect(problem.textContent).toContain('O link da vaga não basta');
    expect(jobField().value).toBe(LINK);
    expect(document.activeElement).toBe(jobField());

    await type(JOB);
    expect(jobField().hasAttribute('aria-invalid')).toBe(false);
    await send();
    expect(startChat.mock.calls[0]![0]).toMatchObject({ text: JOB });
  });
});

describe('A new application without a profile to adapt', () => {
  const text = () => document.body.textContent!.replace(/\s+/g, ' ');
  const press = async (label: string) => {
    [...document.querySelectorAll('button')]
      .find((item) => item.textContent?.trim() === label)!
      .click();
    await settle();
  };

  it('asks for what is missing instead of the job', async () => {
    useProfile(buildProfile());
    await open();
    expect(jobField()).toBeNull();
    expect(text()).toContain('Faltam seu nome completo e uma experiência ou um projeto.');
    await press('Importar currículo');
    expect(router.navigate).toHaveBeenLastCalledWith('/profile/import');
    await press('Preencher à mão');
    expect(router.navigate).toHaveBeenLastCalledWith('/profile');
    await close();

    const named = buildProfile();
    named.basics.fullName = 'Ana Souza';
    useProfile(named);
    await open();
    expect(text()).toContain('Falta uma experiência ou um projeto.');
    await press('Preencher à mão');
    expect(router.navigate).toHaveBeenLastCalledWith('/profile?secao=experiencias');
  });

  it('keeps a job already typed until the profile is enough', async () => {
    await open();
    await type(JOB);
    await close();

    useProfile(buildProfile());
    await open();
    expect(text()).toContain('A vaga que você colou está guardada aqui.');
    await close();

    useProfile(buildFilledProfile());
    await open();
    expect(jobField().value).toBe(JOB);
  });
});
