// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { EMPTY_TRACKING, type ApplicationSummary } from '@vitfolio/shared';
import ApplicationRow from '../../features/applications/history/ApplicationRow.svelte';
import { TrackingController } from '../../features/applications/tracking/tracking.svelte.js';

function createSummary(overrides: Partial<ApplicationSummary> = {}): ApplicationSummary {
  return {
    id: 'app-1',
    jobUrl: null,
    jobTitle: 'Senior Backend Engineer',
    companyName: 'Nubank',
    matchScore: 80,
    pageCount: null,
    densityPreset: 'normal',
    modelUsed: 'deepseek-flash',
    reasoningUsed: 'off',
    status: 'generated',
    hasPdf: true,
    hasDocx: true,
    tracking: EMPTY_TRACKING,
    source: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

let component: ReturnType<typeof mount> | null = null;

function renderRow(overrides: Partial<ApplicationSummary> = {}) {
  const onOpen = vi.fn();
  const tracking = new TrackingController();
  const run = vi.spyOn(tracking, 'run').mockResolvedValue();
  const onSource = vi.fn(async () => {});
  const onDelete = vi.fn();
  const table = document.createElement('table');
  const tbody = document.createElement('tbody');
  table.append(tbody);
  document.body.append(table);
  component = mount(ApplicationRow, {
    target: tbody,
    props: {
      variant: 'preparation',
      item: createSummary(overrides),
      onOpen,
      tracking,
      onSource,
      onDelete
    }
  });
  flushSync();
  const row = tbody.querySelector('tr');
  if (!row) throw new Error('row not rendered');
  return { row, onOpen, run };
}

function getButton(row: HTMLElement, name: RegExp): HTMLButtonElement {
  const button = [...row.querySelectorAll('button')].find((candidate) =>
    name.test(candidate.getAttribute('aria-label') ?? candidate.textContent ?? '')
  );
  if (!button) throw new Error(`button ${name} not found`);
  return button;
}

afterEach(() => {
  if (component) unmount(component);
  component = null;
  document.body.innerHTML = '';
  window.getSelection()?.removeAllRanges();
});

describe('ApplicationRow click behaviour', () => {
  it('opens the application when a non-interactive part of the row is clicked', () => {
    const { row, onOpen } = renderRow();
    row.querySelector('time')!.click();
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith('app-1');
  });

  it('opens the application once when the title is clicked', () => {
    const { row, onOpen } = renderRow();
    getButton(row, /Senior Backend Engineer/).click();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('does not open the application from the primary action button', () => {
    const { row, onOpen, run } = renderRow();
    getButton(row, /Marcar como enviada/).click();
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ kind: 'submit' }));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('gives a ready résumé its file, and a sent one only what is due', () => {
    const { row } = renderRow();
    const file = row.querySelector('a[aria-label^="Baixar PDF"]')!;
    expect(file.getAttribute('href')).toContain('/app-1/');

    void unmount(component!);
    const submittedAt = new Date().toISOString();
    const sent = renderRow({ tracking: { ...EMPTY_TRACKING, submittedAt } }).row;
    expect(sent.querySelector('a[aria-label^="Baixar"]')).toBeNull();
    expect(sent.textContent).not.toContain('Pedir retorno');
  });

  it('does not open the application from the status menu or the "···" trigger', () => {
    const { row, onOpen } = renderRow();
    getButton(row, /Alterar status/).click();
    getButton(row, /Mais ações/).click();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('ignores modified clicks and clicks that finish a text selection', () => {
    const { row, onOpen } = renderRow();
    const company = row.querySelector('p')!;
    company.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    company.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));

    const range = document.createRange();
    range.selectNodeContents(company);
    window.getSelection()!.addRange(range);
    company.click();

    expect(onOpen).not.toHaveBeenCalled();
  });
});
