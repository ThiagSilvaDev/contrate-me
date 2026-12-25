// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import {
  DEFAULT_MODEL_CHOICE,
  type ApplicationDetail,
  type FullProfile,
  type SettingsResponse
} from '@vitfolio/shared';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import ApplicationChatPage from '../../pages/ApplicationChatPage.svelte';
import { buildApplicationDetail } from '../fixtures.js';
import { stubScreen } from '../screen.js';
import { stubMenuApis } from '../select-option.js';

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
  stubMenuApis();
  vi.spyOn(appState, 'loadProfile').mockResolvedValue(null as unknown as FullProfile);
  vi.spyOn(appState, 'loadApplications').mockResolvedValue();
  vi.spyOn(appState, 'loadSettings').mockResolvedValue({
    defaultModel: DEFAULT_MODEL_CHOICE.model,
    defaultReasoning: DEFAULT_MODEL_CHOICE.reasoning
  } as SettingsResponse);
  vi.spyOn(api, 'getChat').mockResolvedValue({ messages: [], checkpoints: [] });
  vi.spyOn(api, 'getApplicationUsage').mockRejectedValue(new Error('unused'));
});

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function openHeader(width: number, overrides: Partial<ApplicationDetail> = {}) {
  stubScreen({ width });
  vi.spyOn(api, 'getApplication').mockResolvedValue(
    buildApplicationDetail({
      jobTitle: 'Desenvolvedora',
      companyName: 'Empresa',
      status: 'analyzed',
      ...overrides
    })
  );
  component = mount(ApplicationChatPage, {
    target: document.body,
    props: { applicationId: 'app' }
  });
  for (let i = 0; i < 5; i++) {
    await tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  flushSync();
  return document.querySelector('header')!.textContent!.replace(/\s+/g, ' ');
}

describe('Chat header', () => {
  it.each([390, 1440])('names the job, the company and its status once at %ipx', async (width) => {
    const header = await openHeader(width);
    expect(header).toContain('Desenvolvedora');
    expect(header).toContain('Empresa');
    expect(header.match(/Analisada/g)).toHaveLength(1);
  });

  it('keeps the status on a phone when the posting names no company', async () => {
    expect(await openHeader(390, { companyName: undefined })).toContain('Analisada');
  });
});
