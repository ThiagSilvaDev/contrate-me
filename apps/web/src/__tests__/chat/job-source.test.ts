// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import {
  DEFAULT_MODEL_CHOICE,
  type ApplicationDetail,
  type FullProfile,
  type SettingsResponse
} from '@vitfolio/shared';
import { api, ApiError } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import * as readiness from '../../lib/readiness.js';
import { router } from '../../lib/router.svelte.js';
import { toast } from '../../lib/toast.svelte.js';
import ApplicationChatPage from '../../pages/ApplicationChatPage.svelte';
import { buildApplicationDetail } from '../fixtures.js';
import { stubScreen } from '../screen.js';
import { chooseOption, stubMenuApis } from '../select-option.js';

// Where the job was found, set on the chat page: with a new job and in the job tab.

const JOB = 'Vaga de desenvolvimento com TypeScript e Node.js.';
const profile = {
  basics: {
    fullName: 'Marina Souza',
    headline: '',
    summary: '',
    email: '',
    phone: '',
    location: '',
    linkedinUrl: '',
    githubUrl: '',
    portfolioUrl: ''
  },
  experiences: [],
  projects: [],
  educations: [],
  skillCategories: [],
  certifications: [],
  languages: []
} as unknown as FullProfile;

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
  stubScreen();
  stubMenuApis();
  localStorage.clear();
  sessionStorage.clear();
  appState.profile = profile;
  vi.spyOn(appState, 'loadProfile').mockResolvedValue(profile);
  vi.spyOn(appState, 'loadSettings').mockResolvedValue({
    defaultModel: DEFAULT_MODEL_CHOICE.model,
    defaultReasoning: DEFAULT_MODEL_CHOICE.reasoning
  } as SettingsResponse);
  vi.spyOn(appState, 'loadApplications').mockResolvedValue();
  vi.spyOn(appState, 'missingKeys').mockReturnValue([]);
  vi.spyOn(readiness, 'evaluateProfileReadiness').mockReturnValue({
    isReadyForApplications: true,
    percent: 100,
    missingLabels: []
  } as unknown as ReturnType<typeof readiness.evaluateProfileReadiness>);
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

async function open(applicationId: string | null) {
  component = mount(ApplicationChatPage, { target: document.body, props: { applicationId } });
  await settle();
}

async function close() {
  if (component) await unmount(component);
  component = null;
  document.body.innerHTML = '';
}

const sourceTrigger = () =>
  [...document.querySelectorAll<HTMLButtonElement>('[data-slot="select-trigger"]')].find((item) =>
    /Onde encontrou a vaga|Origem:/.test(item.textContent ?? '')
  )!;
const jobField = () => document.querySelector<HTMLTextAreaElement>('textarea')!;

function type(text: string) {
  jobField().value = text;
  jobField().dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

async function send() {
  jobField().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await settle();
}

describe('Job source of a new chat', () => {
  it('is chosen beside the job text and sent with it', async () => {
    const startChat = vi.spyOn(api, 'startChat').mockRejectedValue(new ApiError('Sem saldo', 402));
    await open(null);
    await chooseOption(sourceTrigger(), 'Gupy');
    expect(sourceTrigger().textContent).toContain('Gupy');
    type(JOB);
    await send();
    expect(startChat.mock.calls[0]![0]).toMatchObject({ text: JOB, source: 'gupy' });
    // Nothing was stored, so both are still there to send again.
    expect(jobField().value).toBe(JOB);
    expect(sourceTrigger().textContent).toContain('Gupy');
  });

  it('survives a reload together with the job text, and only with it', async () => {
    await open(null);
    await chooseOption(sourceTrigger(), 'Indicação');
    await close();
    await open(null);
    expect(sourceTrigger().textContent).not.toContain('Indicação');

    await chooseOption(sourceTrigger(), 'Indicação');
    type(JOB);
    await close();
    await open(null);
    expect(jobField().value).toBe(JOB);
    expect(sourceTrigger().textContent).toContain('Indicação');
  });

  it('is sent again when the first turn fails after a reload', async () => {
    // The browser reloads while the first turn runs: the page goes away without cleaning up.
    let kept: string | null = null;
    vi.spyOn(api, 'startChat').mockImplementationOnce(async () => {
      kept = sessionStorage.getItem('vitfolio:chat-start');
      await new Promise(() => {});
    });
    await open(null);
    await chooseOption(sourceTrigger(), 'LinkedIn');
    type(JOB);
    await send();
    await close();
    sessionStorage.setItem('vitfolio:chat-start', kept!);

    vi.spyOn(api, 'followTurn').mockImplementation(async (_turnId, onEvent) =>
      onEvent({ type: 'error', message: 'A IA não respondeu.' })
    );
    const startChat = vi.spyOn(api, 'startChat').mockRejectedValue(new ApiError('Sem saldo', 402));
    startChat.mockClear();
    await open(null);
    expect(document.body.textContent).toContain('A IA não respondeu.');
    expect(jobField().value).toBe(JOB);
    await send();
    expect(startChat.mock.calls[0]![0]).toMatchObject({ text: JOB, source: 'linkedin' });
  });
});

describe('Job source in the job tab', () => {
  async function openJobTab(overrides: Partial<ApplicationDetail> = {}) {
    vi.spyOn(api, 'getApplication').mockResolvedValue(
      buildApplicationDetail({
        rawJobText: JOB,
        jobAnalysis: {
          title: 'Desenvolvedora',
          company: 'Empresa',
          location: '',
          seniority: 'Pleno',
          summary: '',
          mustHaveRequirements: [],
          niceToHaveRequirements: [],
          eligibility: [],
          keywords: [],
          technologies: [],
          responsibilities: []
        },
        ...overrides
      })
    );
    vi.spyOn(api, 'getChat').mockResolvedValue({
      messages: [
        {
          id: 'm1',
          applicationId: 'app',
          role: 'user',
          text: JOB,
          status: 'ok',
          cards: [],
          references: [],
          createdAt: '2026-12-15T10:00:00.000Z'
        }
      ],
      checkpoints: []
    });
    vi.spyOn(api, 'getApplicationUsage').mockRejectedValue(new Error('unused'));
    await open('app');
    const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(
      (item) => item.textContent?.trim() === 'Vaga'
    )!;
    tab.focus();
    tab.click();
    await settle();
  }

  it('saves the choice and takes it again after a failure', async () => {
    const failed = vi.spyOn(toast, 'error').mockReturnValue(1);
    const save = vi
      .spyOn(api, 'updateApplicationSource')
      .mockRejectedValueOnce(new Error('Sem conexão'))
      .mockResolvedValueOnce({ source: 'gupy' });
    await openJobTab();
    await chooseOption(sourceTrigger(), 'Gupy');
    expect(failed).toHaveBeenCalledWith('Sem conexão');
    expect(sourceTrigger().textContent).not.toContain('Gupy');

    await chooseOption(sourceTrigger(), 'Gupy');
    expect(save.mock.calls).toEqual([
      ['app', 'gupy'],
      ['app', 'gupy']
    ]);
    expect(sourceTrigger().textContent).toContain('Gupy');
  });

  it('cannot be changed again while a choice is being saved', async () => {
    let saved!: () => void;
    vi.spyOn(api, 'updateApplicationSource').mockReturnValue(
      new Promise((resolve) => (saved = () => resolve({ source: 'gupy' })))
    );
    await openJobTab();
    await chooseOption(sourceTrigger(), 'Gupy');
    expect(sourceTrigger().disabled).toBe(true);
    saved();
    await settle();
    expect(sourceTrigger().disabled).toBe(false);
    expect(sourceTrigger().textContent).toContain('Gupy');
  });
});
