// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import { EMPTY_TRACKING } from '@vitfolio/shared';
import type { TrackedApplication } from '../../features/applications/tracking/next-actions.js';
import { TrackingController } from '../../features/applications/tracking/tracking.svelte.js';
import TrackingDialog from '../../features/applications/tracking/TrackingDialog.svelte';
import { takePendingChatAction } from '../../features/chat/state/chat-launch.js';
import { appState } from '../../lib/app-state.svelte.js';
import { router } from '../../lib/router.svelte.js';
import { toast } from '../../lib/toast.svelte.js';
import { stubMenuApis } from '../select-option.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

const sent: TrackedApplication = {
  id: 'app',
  jobTitle: 'Dev',
  companyName: 'Loja',
  jobUrl: null,
  status: 'generated',
  tracking: { ...EMPTY_TRACKING, submittedAt: daysAgo(9) },
  updatedAt: daysAgo(9)
};

let component: ReturnType<typeof mount> | null = null;
let tracking: TrackingController;
const changed = vi.fn();
const save = vi.spyOn(appState, 'updateApplicationTracking');
const restore = vi.spyOn(appState, 'restoreApplicationTracking');
const told = vi.spyOn(toast, 'withAction');

beforeEach(() => {
  stubMenuApis();
  save.mockImplementation(async (_id, input) => ({
    ...sent.tracking,
    ...('status' in input && input.status === 'responded' ? { respondedAt: daysAgo(0) } : {})
  }));
  restore.mockImplementation(async (_id, before) => before);
  told.mockReturnValue(7);
  tracking = new TrackingController(changed);
  component = mount(TrackingDialog, { target: document.body, props: { tracking } });
});

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

async function settle() {
  for (let i = 0; i < 3; i++) {
    await tick();
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  flushSync();
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const button = (label: string) =>
  [...dialog().querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!;

async function press(label: string) {
  button(label).click();
  await settle();
}

describe('registering what happened to a sent application', () => {
  it('says why it is due, registers the answer and takes it back', async () => {
    await tracking.run({ kind: 'check-in', item: sent, at: '', days: 9 });
    await settle();
    expect(dialog().textContent).toContain('Alguma novidade?');
    expect(dialog().textContent).toContain('Envio registrado há 9 dias, sem resposta.');

    await press('A empresa respondeu');
    expect(save).toHaveBeenCalledWith('app', { status: 'responded' });
    expect(changed).toHaveBeenCalledWith(
      'app',
      expect.objectContaining({ respondedAt: expect.any(String) })
    );
    expect(tracking.open).toBe(false);

    const [title, , action] = told.mock.calls[0]!;
    expect(title).toBe('Resposta registrada.');
    expect(action.label).toBe('Desfazer');
    action.onClick();
    await settle();
    expect(restore).toHaveBeenCalledWith('app', sent.tracking);
    expect(changed).toHaveBeenLastCalledWith('app', sent.tracking);
  });

  it('asks when the interview is before it registers one', async () => {
    await tracking.choose(sent, 'interview');
    await settle();
    expect(save).not.toHaveBeenCalled();

    const field = dialog().querySelector<HTMLInputElement>('#interview-date')!;
    await press('Salvar entrevista');
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain(
      'Informe o dia e a hora'
    );
    expect(document.activeElement).toBe(field);
    expect(save).not.toHaveBeenCalled();

    field.value = '2027-01-08T14:00';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await press('Salvar entrevista');
    expect(save).toHaveBeenCalledWith('app', {
      status: 'interview',
      interviewDate: new Date(2027, 0, 8, 14).toISOString()
    });

    await tracking.choose(sent, 'interview');
    await settle();
    await press('Ainda não sei a data');
    expect(save).toHaveBeenLastCalledWith('app', { status: 'interview' });
  });

  it('writes the message to the company, copies it and registers that it was sent', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', Object.assign(navigator, { clipboard: { writeText } }));
    vi.spyOn(toast, 'success').mockReturnValue(1);
    await tracking.run({ kind: 'follow-up', item: sent, at: '', days: 9 });
    await settle();
    const main = () => dialog().querySelector('button.bg-primary')?.textContent?.trim();
    expect(main()).toBe('Copiar mensagem');
    await press('Copiar mensagem');
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('vaga de Dev'));
    expect(main()).toBe('Já pedi retorno');
    await press('Já pedi retorno');
    expect(save).toHaveBeenCalledWith('app', { followedUp: true });
    vi.unstubAllGlobals();
  });

  it('keeps the dialog open and says why when the change is not saved', async () => {
    const failed = vi.spyOn(toast, 'error').mockReturnValue(1);
    save.mockRejectedValueOnce(new Error('Sem conexão'));
    tracking.show(sent, 'news');
    await settle();
    await press('Recebi uma recusa');
    expect(failed).toHaveBeenCalledWith('Sem conexão');
    expect(tracking.open).toBe(true);
    expect(told).not.toHaveBeenCalled();
    expect(button('Recebi uma recusa').disabled).toBe(false);
  });

  it('opens the conversation to prepare the interview', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await tracking.run({ kind: 'interview', item: sent, at: '', days: 0 });
    expect(navigate).toHaveBeenCalledWith('/applications/app');
    expect(takePendingChatAction('app')).toBe('interview');
    expect(takePendingChatAction('app')).toBeNull();
  });
});
