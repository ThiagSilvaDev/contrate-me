import { describe, expect, it } from 'vitest';
import type { ApplicationTracking } from '@contrate-me/shared';
import { HttpError } from '../../lib/http-error.js';
import { EMPTY_TRACKING, nextTracking, type TrackingSubject } from '../../services/tracking.js';

const EARLIER = '2026-01-01T00:00:00.000Z';
const NOW = '2026-02-01T00:00:00.000Z';

const subject = (
  tracking: Partial<ApplicationTracking> = {},
  generated = true
): TrackingSubject => ({
  status: generated ? 'generated' : 'reviewing',
  hasPdf: generated,
  hasDocx: generated,
  tracking: { ...EMPTY_TRACKING, ...tracking }
});

const conflict = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    return err instanceof HttpError ? err.statusCode : err;
  }
  return null;
};

describe('nextTracking', () => {
  it('clears everything when untracked, even before a résumé exists', () => {
    expect(nextTracking(subject({ submittedAt: EARLIER }, false), 'untracked', NOW)).toEqual(
      EMPTY_TRACKING
    );
  });

  it('needs a generated résumé before the first submission', () => {
    expect(conflict(() => nextTracking(subject({}, false), 'submitted', NOW))).toBe(409);
    // Already submitted: later moves no longer need the files.
    expect(nextTracking(subject({ submittedAt: EARLIER }, false), 'responded', NOW)).toMatchObject({
      submittedAt: EARLIER,
      respondedAt: NOW
    });
  });

  it('fills earlier milestones, keeps their dates and clears later ones', () => {
    expect(nextTracking(subject(), 'interview', NOW)).toEqual({
      ...EMPTY_TRACKING,
      submittedAt: NOW,
      respondedAt: NOW,
      interviewAt: NOW
    });
    const reopened = nextTracking(
      subject({
        submittedAt: EARLIER,
        respondedAt: EARLIER,
        offerAt: EARLIER,
        outcome: 'rejected',
        outcomeAt: EARLIER
      }),
      'responded',
      NOW
    );
    expect(reopened).toEqual({ ...EMPTY_TRACKING, submittedAt: EARLIER, respondedAt: EARLIER });
  });

  it('closes with an outcome only after submission and keeps its first date', () => {
    expect(conflict(() => nextTracking(subject(), 'rejected', NOW))).toBe(409);
    const closed = nextTracking(subject({ submittedAt: EARLIER }), 'rejected', NOW);
    expect(closed).toMatchObject({ submittedAt: EARLIER, outcome: 'rejected', outcomeAt: NOW });
    expect(
      nextTracking(subject({ ...closed, outcomeAt: EARLIER }), 'rejected', NOW).outcomeAt
    ).toBe(EARLIER);
    expect(
      nextTracking(subject({ ...closed, outcomeAt: EARLIER }), 'withdrawn', NOW)
    ).toMatchObject({ outcome: 'withdrawn', outcomeAt: NOW });
  });
});
