// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import type { ApplicationSummary, ApplicationTracking } from '@vitfolio/shared';
import { takePendingChatStart } from '../../features/chat/state/chat-launch.js';
import { appState } from '../../lib/app-state.svelte.js';
import { router } from '../../lib/router.svelte.js';
import OverviewPage from '../../pages/OverviewPage.svelte';
import { buildApplicationDetail, buildSettings } from '../fixtures.js';
import { buildFilledProfile, buildProfile } from '../profile/import/import-fixtures.js';
import { chooseOption, stubMenuApis } from '../select-option.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

const application = (
  id: string,
  tracking: Partial<ApplicationTracking> = {},
  overrides: Partial<ApplicationSummary> = {}
): ApplicationSummary => {
  const base = buildApplicationDetail();
  return {
    ...base,
    id,
    jobTitle: `Vaga ${id}`,
    status: 'generated',
    tracking: { ...base.tracking, ...tracking },
    ...overrides
  };
};

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
  stubMenuApis();
  vi.spyOn(appState, 'loadApplications').mockResolvedValue();
});

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  appState.applications = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function settle() {
  for (let i = 0; i < 3; i++) {
    await tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  flushSync();
}

async function render(applications: ApplicationSummary[]) {
  appState.applications = applications;
  component = mount(OverviewPage, { target: document.body });
  await settle();
}

const text = (root: Element = document.body) => root.textContent!.replace(/\s+/g, ' ').trim();
const section = (id: string) => document.querySelector(`section[aria-labelledby="${id}"]`)!;

describe('OverviewPage', () => {
  it('starts with what needs action, how long it waits and a link to each application', async () => {
    await render([
      application('sent', { submittedAt: daysAgo(9) }),
      application('ready', {}, { updatedAt: daysAgo(3) }),
      application('interview', {
        submittedAt: daysAgo(30),
        respondedAt: daysAgo(20),
        interviewAt: daysAgo(4)
      }),
      application('recent', { submittedAt: daysAgo(2) })
    ]);
    const queue = section('next-actions');
    const rows = [...queue.querySelectorAll('li')];
    expect(rows.map((row) => row.querySelector('a')!.getAttribute('href'))).toEqual([
      '/applications/interview',
      '/applications/ready',
      '/applications/sent'
    ]);
    expect(text(rows[0]!)).toContain('Entrevista registrada há 4 dias');
    expect(text(rows[1]!)).toContain('Pronta e parada há 3 dias, sem envio registrado');
    expect(text(rows[2]!)).toContain('Envio registrado há 9 dias, sem resposta');

    const form = document.querySelector('form')!;
    expect(queue.compareDocumentPosition(form)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('sums up the last 30 days in counts', async () => {
    await render([
      application('a', { submittedAt: daysAgo(9), outcome: 'rejected', outcomeAt: daysAgo(1) }),
      application('b', { submittedAt: daysAgo(2) }),
      application('old', { submittedAt: daysAgo(60), respondedAt: daysAgo(50) })
    ]);
    const summary = text(section('recent-results'));
    expect(summary).toContain('Respostas 1 de 2');
    expect(summary).toContain('Entrevistas 0 de 2');
    expect(summary).toContain('Aguardando 1');
    expect(summary).not.toContain('%');
  });

  it('says so when nothing was sent lately or needs action', async () => {
    await render([application('offer', { submittedAt: daysAgo(60), offerAt: daysAgo(3) })]);
    expect(text(section('next-actions'))).toContain('Tudo em dia');
    expect(text(section('recent-results'))).toContain('Nenhum envio registrado neste período');
  });

  it('starts a chat with the job and, when chosen, where it was found', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await render([application('a')]);
    const job = 'Vaga de desenvolvimento com TypeScript e Node.js para o time de pagamentos.';
    const field = document.querySelector<HTMLTextAreaElement>('#quick-start')!;
    const start = async () => {
      field.value = job;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('form')!.requestSubmit();
      await settle();
    };

    await start();
    expect(navigate).toHaveBeenCalledWith('/applications/new');
    expect(takePendingChatStart()).toEqual({ text: job, source: null });

    const trigger = document.querySelector<HTMLElement>('[data-slot="select-trigger"]')!;
    await chooseOption(trigger, 'Gupy');
    expect(text(trigger)).toContain('Gupy');
    await start();
    expect(takePendingChatStart()).toEqual({ text: job, source: 'gupy' });
  });

  it('says what is wrong with the job next to the field, without leaving the page', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await render([application('a')]);
    const field = document.querySelector<HTMLTextAreaElement>('#quick-start')!;
    field.value = 'https://www.linkedin.com/jobs/view/4012345678';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('form')!.requestSubmit();
    await settle();
    expect(text(document.querySelector('#quick-start-error')!)).toContain('não abre links');
    expect(document.activeElement).toBe(field);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('offers a new application at the top, once there is something else on the page', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const shortcut = () =>
      [...document.querySelectorAll('header button')].find(
        (item) => text(item) === 'Nova candidatura'
      ) as HTMLButtonElement | undefined;

    await render([application('a')]);
    shortcut()!.click();
    expect(navigate).toHaveBeenCalledWith('/applications/new');

    await unmount(component!);
    await render([]);
    expect(shortcut()).toBeUndefined();
  });
});

describe('OverviewPage of a newcomer', () => {
  const steps = () => document.querySelector('section[aria-labelledby="first-steps"]')!;

  beforeEach(() => {
    appState.settings = buildSettings();
  });

  afterEach(() => {
    appState.settings = null;
    appState.profile = null;
  });

  it('asks for a job only when there is a profile to adapt', async () => {
    appState.profile = buildProfile();
    await render([]);
    expect(text(steps())).toContain('0 de 4 concluídos');
    expect(document.querySelector('form')).toBeNull();

    appState.profile = buildFilledProfile();
    await settle();
    expect(text(steps())).toContain('Cole o texto da vaga no campo abaixo');
    expect(document.querySelector('form #quick-start')).not.toBeNull();
  });

  it('shows the only application once, as the step it is in', async () => {
    appState.profile = buildFilledProfile();
    await render([application('first', {}, { status: 'reviewing', hasPdf: false })]);
    expect(text(steps())).toContain('Vaga first · Empresa');
    expect(section('next-actions')).toBeNull();

    appState.applications = [
      ...appState.applications,
      application('second', {}, { status: 'analyzed', hasPdf: false })
    ];
    await settle();
    expect(section('next-actions').querySelectorAll('li')).toHaveLength(2);
  });
});
