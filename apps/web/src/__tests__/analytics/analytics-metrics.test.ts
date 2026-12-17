import { describe, expect, it } from 'vitest';
import type { ApplicationSummary } from '@contrate-me/shared';
import { computeAnalyticsMetrics } from '../../features/analytics/analytics-metrics.js';
import { monthlyOutcomes, nextActions } from '../../features/applications/history/next-actions.js';
import {
  funnelStages,
  isAwaitingResponse,
  recentActivity,
  responseOutcomes,
  trackedOutcomes,
  weeklyActivity
} from '../../features/analytics/application-activity.js';

function trackingOf(
  overrides: Partial<ApplicationSummary['tracking']> = {}
): ApplicationSummary['tracking'] {
  return {
    submittedAt: null,
    respondedAt: null,
    interviewAt: null,
    offerAt: null,
    outcome: null,
    outcomeAt: null,
    ...overrides
  };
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
    tracking: trackingOf({ submittedAt: null, respondedAt: null, interviewAt: null }),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

describe('analytics-metrics helpers', () => {
  it('uses local calendar boundaries for weekly activity and compares two seven-day windows', () => {
    const now = new Date(2026, 10, 27, 12);
    const items = [14, 20, 21, 22, 23, 27, 28].map((day) =>
      createSummary(String(day), 'analyzed', {
        createdAt: new Date(2026, 10, day, 10).toISOString(),
        tracking: trackingOf({
          submittedAt: day === 14 ? new Date(2026, 10, 24, 10).toISOString() : null,
          respondedAt: null,
          interviewAt: null
        })
      })
    );

    expect(recentActivity(items, now)).toEqual({ current: 4, previous: 2 });
    const weeks = weeklyActivity(items, now);
    expect(weeks.map(({ count }) => count)).toEqual([0, 0, 0, 0, 0, 1, 3, 2]);
    expect(weeks.map(({ submitted }) => submitted)).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
  });

  it('counts submitted applications with recorded outcomes independently of PDF generation', () => {
    const waiting = createSummary('1', 'reviewing', {
      tracking: trackingOf({ submittedAt: '2026-01-01', respondedAt: null, interviewAt: null })
    });
    const interviewed = createSummary('2', 'failed', {
      tracking: trackingOf({
        submittedAt: '2026-01-01',
        respondedAt: '2026-01-02',
        interviewAt: '2026-01-03'
      })
    });
    const generated = createSummary('3', 'generated');
    const items = [waiting, interviewed, generated];

    expect(items.filter(isAwaitingResponse)).toEqual([waiting]);
    expect(trackedOutcomes(items)).toEqual({ submitted: 2, interviews: 1, interviewRate: 50 });
    expect(trackedOutcomes([generated]).interviewRate).toBeNull();
  });

  it('stops waiting for a response once the application is closed', () => {
    const closed = createSummary('1', 'generated', {
      tracking: trackingOf({
        submittedAt: '2026-01-01',
        outcome: 'no_response',
        outcomeAt: '2026-02-01'
      })
    });
    const open = createSummary('2', 'generated', {
      tracking: trackingOf({ submittedAt: '2026-01-01' })
    });
    const now = new Date('2026-03-01');

    expect([closed, open].filter(isAwaitingResponse)).toEqual([open]);
    expect(responseOutcomes([closed, open]).awaiting).toBe(1);
    // Closed applications never need a follow-up, even after the waiting period.
    const followUps = nextActions([closed, open], now).find(({ action }) => action === 'follow-up');
    expect(followUps?.items).toEqual([open]);
  });

  it('computes funnel conversion from the previous stage and response rate from submissions', () => {
    const items = [
      createSummary('1', 'generated', {
        tracking: trackingOf({
          submittedAt: '2026-01-01',
          respondedAt: '2026-01-05',
          interviewAt: '2026-01-09',
          offerAt: '2026-01-12'
        })
      }),
      createSummary('2', 'generated', {
        tracking: trackingOf({ submittedAt: '2026-01-01', respondedAt: null, interviewAt: null })
      }),
      createSummary('3', 'generated'),
      createSummary('4', 'analyzed')
    ];

    expect(funnelStages(items).map(({ count, conversion }) => [count, conversion])).toEqual([
      [4, null],
      [3, 75],
      [2, 67],
      [1, 50],
      [1, 100],
      [1, 100]
    ]);
    expect(responseOutcomes(items)).toEqual({
      submitted: 2,
      responded: 1,
      awaiting: 1,
      responseRate: 50
    });
    expect(
      funnelStages([]).every(({ share, conversion }) => share === 0 && conversion === null)
    ).toBe(true);
  });

  it('returns empty metrics when there are no applications', () => {
    const metrics = computeAnalyticsMetrics([]);

    expect(metrics.summary.total).toBe(0);
    expect(metrics.topApplications).toEqual([]);
    expect(metrics.matchBuckets.every((bucket) => bucket.count === 0)).toBe(true);
  });

  it('computes match buckets and ranks top applications', () => {
    const items: ApplicationSummary[] = [
      createSummary('1', 'generated', {
        matchScore: 92,
        densityPreset: 'normal',
        modelUsed: 'deepseek-flash'
      }),
      createSummary('2', 'generated', {
        matchScore: 84,
        densityPreset: 'compact',
        modelUsed: 'deepseek-flash'
      }),
      createSummary('3', 'reviewing', {
        matchScore: 70,
        densityPreset: 'normal',
        modelUsed: 'deepseek-flash'
      }),
      createSummary('4', 'failed', {
        matchScore: 45,
        densityPreset: 'compact',
        modelUsed: 'deepseek-flash'
      }),
      createSummary('5', 'draft', {
        matchScore: null,
        densityPreset: 'normal',
        modelUsed: 'deepseek-flash'
      })
    ];

    const metrics = computeAnalyticsMetrics(items);

    expect(metrics.matchBuckets.map((b) => [b.id, b.count])).toEqual([
      ['high', 2],
      ['good', 1],
      ['partial', 1]
    ]);

    expect(metrics.topApplications.map((a) => a.id)).toEqual(['1', '2', '3', '4']);
  });
});

describe('overview actions and results', () => {
  it('prioritizes reviews, generation and unsent résumés before overdue follow-ups', () => {
    const now = new Date('2026-11-29T12:00:00Z');
    const waiting = (id: string, submittedAt: string, respondedAt: string | null = null) =>
      createSummary(id, 'generated', {
        tracking: trackingOf({ submittedAt, respondedAt, interviewAt: null })
      });
    const items = [
      waiting('overdue', '2026-11-22T11:59:59Z'),
      waiting('exactly-seven-days', '2026-11-22T12:00:00Z'),
      waiting('responded', '2026-11-01T12:00:00Z', '2026-11-22T12:00:00Z'),
      createSummary('unsent', 'generated'),
      createSummary('analyzed', 'analyzed'),
      createSummary('reviewing', 'reviewing')
    ];

    expect(nextActions(items, now).map(({ items }) => items.map(({ id }) => id))).toEqual([
      ['reviewing'],
      ['analyzed'],
      ['unsent'],
      ['overdue']
    ]);
  });

  it('measures interview conversion within this month’s submissions', () => {
    const now = new Date(2026, 10, 29);
    const recentSubmission = new Date(2026, 10, 10).toISOString();
    const interviewAt = new Date(2026, 10, 20).toISOString();
    const items = [
      createSummary('interview', 'generated', {
        tracking: trackingOf({
          submittedAt: recentSubmission,
          respondedAt: interviewAt,
          interviewAt
        })
      }),
      createSummary('awaiting', 'generated', {
        tracking: trackingOf({
          submittedAt: recentSubmission,
          respondedAt: null,
          interviewAt: null
        })
      }),
      createSummary('previous-month', 'generated', {
        tracking: trackingOf({
          submittedAt: new Date(2026, 9, 31).toISOString(),
          respondedAt: interviewAt,
          interviewAt
        })
      })
    ];

    expect(monthlyOutcomes(items, now)).toEqual({ submitted: 2, interviews: 1, interviewRate: 50 });
  });
});
