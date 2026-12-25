import { describe, expect, it } from 'vitest';
import { EMPTY_TRACKING, type ApplicationSummary } from '@vitfolio/shared';
import {
  computeHistoryStats,
  defaultHistoryTab,
  filterApplications,
  formatRelativeTime,
  sortApplications,
  statusMenuModel,
  trackingChangeLoss
} from '../../features/applications/history/application-status.js';

function trackingOf(
  overrides: Partial<ApplicationSummary['tracking']> = {}
): ApplicationSummary['tracking'] {
  return { ...EMPTY_TRACKING, ...overrides };
}

function createSummary(
  id: string,
  status: ApplicationSummary['status'],
  overrides: Partial<ApplicationSummary> = {}
): ApplicationSummary {
  return {
    id,
    jobUrl: null,
    jobTitle: `Vaga ${id}`,
    companyName: `Empresa ${id}`,
    matchScore: null,
    pageCount: null,
    densityPreset: 'normal',
    modelUsed: 'deepseek-flash',
    reasoningUsed: 'off',
    status,
    hasPdf: status === 'generated',
    tracking: EMPTY_TRACKING,
    source: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

describe('application-status helpers', () => {
  const sampleItems: ApplicationSummary[] = [
    createSummary('1', 'generated', {
      jobTitle: 'Senior Backend Engineer',
      companyName: 'Nubank',
      matchScore: 92
    }),
    createSummary('2', 'reviewing', {
      jobTitle: 'Full-Stack Developer',
      companyName: 'Mercado Livre',
      matchScore: 75
    }),
    createSummary('3', 'analyzed', {
      jobTitle: 'Platform Engineer',
      companyName: 'Stone',
      matchScore: null
    }),
    createSummary('4', 'draft', {
      jobTitle: 'Software Engineer',
      companyName: '',
      matchScore: null
    }),
    createSummary('5', 'failed', {
      jobTitle: 'Tech Lead',
      companyName: 'iFood',
      matchScore: 55
    })
  ];

  it('counts applications by phase and the ones that need attention', () => {
    expect(computeHistoryStats([])).toEqual({
      total: 0,
      preparation: 0,
      tracking: 0,
      closed: 0,
      attention: 0
    });

    expect(computeHistoryStats(sampleItems)).toEqual({
      total: 5,
      preparation: 5,
      tracking: 0,
      closed: 0,
      attention: 1
    });
  });

  it('splits applications by phase once they are sent or closed', () => {
    const sent = createSummary('6', 'generated', {
      tracking: trackingOf({ submittedAt: '2026-01-02T00:00:00.000Z' })
    });
    const closed = createSummary('7', 'generated', {
      tracking: trackingOf({
        submittedAt: '2026-01-02T00:00:00.000Z',
        outcome: 'rejected',
        outcomeAt: '2026-01-05T00:00:00.000Z'
      })
    });
    const items = [...sampleItems, sent, closed];

    expect(computeHistoryStats(items)).toMatchObject({ preparation: 5, tracking: 1, closed: 1 });
    expect(filterApplications(items, 'preparation', '')).toHaveLength(5);
    expect(filterApplications(items, 'tracking', '').map((a) => a.id)).toEqual(['6']);
    expect(filterApplications(items, 'closed', '').map((a) => a.id)).toEqual(['7']);
  });

  it('filters applications by tab and case-insensitive search query across title and company', () => {
    expect(filterApplications(sampleItems, 'preparation', '')).toHaveLength(5);
    expect(filterApplications(sampleItems, 'attention', '').map((a) => a.id)).toEqual(['5']);

    expect(filterApplications(sampleItems, 'preparation', '  mercado  ').map((a) => a.id)).toEqual([
      '2'
    ]);
    expect(filterApplications(sampleItems, 'attention', 'ifood').map((a) => a.id)).toEqual(['5']);
    expect(filterApplications(sampleItems, 'tracking', 'ifood')).toEqual([]);
  });

  it('offers the steps once there is a file to send, and giving up at any point', () => {
    const groups = (item: ApplicationSummary) =>
      statusMenuModel(item).groups.map(({ options }) => options.map(({ label }) => label));
    const steps = ['Enviada', 'Resposta recebida', 'Entrevista', 'Oferta'];

    expect(groups(createSummary('a', 'reviewing'))).toEqual([['Desistiu']]);
    expect(groups(createSummary('b', 'generated'))).toEqual([steps, ['Desistiu']]);
    // A failed generation that still has a file can still be sent.
    const failed = createSummary('c', 'failed', { hasPdf: false, hasDocx: true });
    expect(groups(failed)).toEqual([steps, ['Desistiu']]);
    expect(groups(createSummary('d', 'failed', { hasPdf: false }))).toEqual([['Desistiu']]);
  });

  it('marks where a sent application is and lets it be reopened after it ends', () => {
    const at = '2026-01-02T00:00:00.000Z';
    expect(statusMenuModel(createSummary('a', 'generated')).canReset).toBe(false);

    const interview = statusMenuModel(
      createSummary('b', 'generated', {
        tracking: trackingOf({ submittedAt: at, respondedAt: at, interviewAt: at })
      })
    );
    expect(interview.groups[0]!.current).toBe('interview');
    expect(interview.groups[1]!.options.map(({ value }) => value)).toEqual([
      'accepted',
      'rejected',
      'no_response',
      'withdrawn'
    ]);
    expect(interview.canReset).toBe(true);

    const closed = statusMenuModel(
      createSummary('c', 'generated', {
        tracking: trackingOf({ submittedAt: at, outcome: 'rejected', outcomeAt: at })
      })
    );
    expect(closed.groups.map((g) => [g.label, g.current])).toEqual([
      ['Reabrir em', null],
      ['Encerrar', 'rejected']
    ]);

    // Given up before it was sent: it goes back to the preparation.
    const dropped = statusMenuModel(
      createSummary('d', 'reviewing', {
        tracking: trackingOf({ outcome: 'withdrawn', outcomeAt: at })
      })
    );
    expect(dropped).toMatchObject({ groups: [{ current: 'withdrawn' }], canReset: true });
  });

  it('lists what a status change would erase so it can be confirmed', () => {
    const at = '2026-01-02T00:00:00.000Z';
    const full = trackingOf({ submittedAt: at, respondedAt: at, interviewAt: at });

    expect(trackingChangeLoss(full, 'offer')).toEqual([]);
    expect(trackingChangeLoss(full, 'interview')).toEqual([]);
    expect(trackingChangeLoss(full, 'submitted')).toEqual(['Resposta recebida', 'Entrevista']);
    expect(trackingChangeLoss(full, 'rejected')).toEqual([]);
    expect(trackingChangeLoss(full, 'untracked')).toEqual([
      'Enviada',
      'Resposta recebida',
      'Entrevista'
    ]);
    // Reopening a closed application at its last milestone loses nothing but the outcome.
    const closed = { ...full, outcome: 'rejected' as const, outcomeAt: at };
    expect(trackingChangeLoss(closed, 'interview')).toEqual([]);
    expect(trackingChangeLoss(closed, 'untracked')).toEqual([
      'Enviada',
      'Resposta recebida',
      'Entrevista',
      'Recusada'
    ]);
    // Nothing was sent, so taking the application back loses nothing.
    const dropped = trackingOf({ outcome: 'withdrawn', outcomeAt: at });
    expect(trackingChangeLoss(dropped, 'untracked')).toEqual([]);
  });
});

describe('formatRelativeTime', () => {
  const now = new Date('2026-11-26T12:00:00Z').getTime();

  it('formats recent and older timestamps in pt-BR', () => {
    expect(formatRelativeTime('2026-11-26T11:59:40Z', now)).toBe('agora');
    expect(formatRelativeTime('2026-11-26T09:00:00Z', now)).toBe('há 3 horas');
    expect(formatRelativeTime('2026-11-25T12:00:00Z', now)).toBe('ontem');
    expect(formatRelativeTime('2026-11-21T12:00:00Z', now)).toBe('há 5 dias');
  });

  it('returns an empty string for invalid dates', () => {
    expect(formatRelativeTime('not-a-date', now)).toBe('');
  });
});

describe('sortApplications', () => {
  const a = createSummary('a', 'generated', {
    matchScore: 70,
    updatedAt: '2026-03-01T00:00:00.000Z'
  });
  const b = createSummary('b', 'generated', {
    matchScore: null,
    updatedAt: '2026-01-01T00:00:00.000Z'
  });
  const c = createSummary('c', 'generated', {
    matchScore: 90,
    updatedAt: '2026-02-01T00:00:00.000Z'
  });
  const ids = (list: ApplicationSummary[]) => list.map((i) => i.id);

  it('sorts by score without mutating input and keeps missing scores last', () => {
    const input = [a, b, c];
    expect(ids(sortApplications(input, { key: 'matchScore', direction: 'desc' }))).toEqual([
      'c',
      'a',
      'b'
    ]);
    expect(ids(sortApplications(input, { key: 'matchScore', direction: 'asc' }))).toEqual([
      'a',
      'c',
      'b'
    ]);
    expect(ids(input)).toEqual(['a', 'b', 'c']);
  });

  it('sorts by update date', () => {
    expect(ids(sortApplications([a, b, c], { key: 'updatedAt', direction: 'desc' }))).toEqual([
      'a',
      'c',
      'b'
    ]);
  });
});

describe('sortApplications by send date', () => {
  const sent = (id: string, submittedAt: string | null) =>
    createSummary(id, 'generated', { tracking: trackingOf({ submittedAt }) });
  const ids = (list: ApplicationSummary[]) => list.map((item) => item.id);

  it('orders by send date and keeps unsent applications last in both directions', () => {
    const items = [
      sent('old', '2026-01-01T00:00:00.000Z'),
      sent('none', null),
      sent('new', '2026-03-01T00:00:00.000Z')
    ];
    expect(ids(sortApplications(items, { key: 'submittedAt', direction: 'desc' }))).toEqual([
      'new',
      'old',
      'none'
    ]);
    expect(ids(sortApplications(items, { key: 'submittedAt', direction: 'asc' }))).toEqual([
      'old',
      'new',
      'none'
    ]);
  });
});

describe('defaultHistoryTab', () => {
  it('opens the first list that has applications', () => {
    const stats = { preparation: 0, tracking: 0, closed: 0 };
    expect(defaultHistoryTab(stats)).toBe('preparation');
    expect(defaultHistoryTab({ ...stats, preparation: 2, closed: 1 })).toBe('preparation');
    expect(defaultHistoryTab({ ...stats, tracking: 3, closed: 1 })).toBe('tracking');
    expect(defaultHistoryTab({ ...stats, closed: 1 })).toBe('closed');
  });
});
