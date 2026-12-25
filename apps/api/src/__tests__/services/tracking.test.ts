import { describe, expect, it } from 'vitest';
import {
  EMPTY_TRACKING,
  type ApplicationTracking,
  type ApplicationTrackingInput,
  type ApplicationTrackingStatus
} from '@vitfolio/shared';
import { HttpError } from '../../lib/http-error.js';
import { nextTracking, type TrackingSubject } from '../../services/tracking.js';

const EARLIER = '2026-01-01T00:00:00.000Z';
const NOW = '2026-02-01T00:00:00.000Z';
const LATER = '2026-03-01T14:00:00.000Z';

const subject = (
  tracking: Partial<ApplicationTracking> = {},
  generated = true
): TrackingSubject => ({
  status: generated ? 'generated' : 'reviewing',
  hasPdf: generated,
  hasDocx: generated,
  tracking: { ...EMPTY_TRACKING, ...tracking }
});

const move = (from: TrackingSubject, status: ApplicationTrackingStatus) =>
  nextTracking(from, { status }, NOW);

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
    const sent = subject({ submittedAt: EARLIER, followedUpAt: EARLIER, remindAt: LATER }, false);
    expect(move(sent, 'untracked')).toEqual(EMPTY_TRACKING);
  });

  it('needs a generated résumé before the first submission', () => {
    expect(conflict(() => move(subject({}, false), 'submitted'))).toBe(409);
    // Already submitted: later moves no longer need the files.
    expect(move(subject({ submittedAt: EARLIER }, false), 'responded')).toMatchObject({
      submittedAt: EARLIER,
      respondedAt: NOW
    });
  });

  it('fills earlier milestones, keeps their dates and clears later ones', () => {
    expect(move(subject(), 'interview')).toEqual({
      ...EMPTY_TRACKING,
      submittedAt: NOW,
      respondedAt: NOW,
      interviewAt: NOW
    });
    const reopened = move(
      subject({
        submittedAt: EARLIER,
        respondedAt: EARLIER,
        offerAt: EARLIER,
        outcome: 'rejected',
        outcomeAt: EARLIER
      }),
      'responded'
    );
    expect(reopened).toEqual({ ...EMPTY_TRACKING, submittedAt: EARLIER, respondedAt: EARLIER });
  });

  it('closes with an outcome only after submission and keeps its first date', () => {
    expect(conflict(() => move(subject(), 'rejected'))).toBe(409);
    expect(conflict(() => move(subject(), 'accepted'))).toBe(409);
    const closed = move(subject({ submittedAt: EARLIER }), 'rejected');
    expect(closed).toMatchObject({ submittedAt: EARLIER, outcome: 'rejected', outcomeAt: NOW });
    expect(move(subject({ ...closed, outcomeAt: EARLIER }), 'rejected').outcomeAt).toBe(EARLIER);
    expect(move(subject({ ...closed, outcomeAt: EARLIER }), 'withdrawn')).toMatchObject({
      outcome: 'withdrawn',
      outcomeAt: NOW
    });
  });

  it('lets the user give up at any point, without making up a submission', () => {
    expect(move(subject({}, false), 'withdrawn')).toEqual({
      ...EMPTY_TRACKING,
      outcome: 'withdrawn',
      outcomeAt: NOW
    });
  });

  it('takes an accepted offer as an offer received', () => {
    const interview = { submittedAt: EARLIER, respondedAt: EARLIER, interviewAt: EARLIER };
    expect(move(subject({ ...interview, remindAt: LATER }), 'accepted')).toEqual({
      ...EMPTY_TRACKING,
      ...interview,
      offerAt: NOW,
      outcome: 'accepted',
      outcomeAt: NOW
    });
  });

  it('keeps when the interview is apart from when it was registered', () => {
    const interview = (interviewDate?: string | null): ApplicationTrackingInput => ({
      status: 'interview',
      interviewDate
    });
    const sent = subject({ submittedAt: EARLIER, respondedAt: EARLIER });
    const scheduled = nextTracking(sent, interview(LATER), NOW);
    expect(scheduled).toMatchObject({ interviewAt: NOW, interviewDate: LATER });
    // The date moves with the user: another one, none yet, or none any more.
    const again = subject({ ...scheduled, interviewAt: EARLIER });
    expect(nextTracking(again, interview(NOW), NOW)).toMatchObject({
      interviewAt: EARLIER,
      interviewDate: NOW
    });
    expect(nextTracking(again, interview(), NOW).interviewDate).toBeNull();
    expect(move(again, 'offer').interviewDate).toBe(LATER);
    expect(move(again, 'responded').interviewDate).toBeNull();
  });

  it('registers a request for news and a reminder, only after the submission', () => {
    expect(conflict(() => nextTracking(subject(), { followedUp: true }, NOW))).toBe(409);
    expect(conflict(() => nextTracking(subject(), { remindAt: LATER }, NOW))).toBe(409);

    const sent = { ...EMPTY_TRACKING, submittedAt: EARLIER };
    const postponed = nextTracking(subject(sent), { remindAt: LATER }, NOW);
    expect(postponed).toEqual({ ...sent, remindAt: LATER });
    const asked = nextTracking(subject(postponed), { followedUp: true }, NOW);
    expect(asked).toEqual({ ...sent, followedUpAt: NOW });
    // The next step keeps that date; the reminder was about the step before.
    const answered = nextTracking(
      subject({ ...asked, remindAt: LATER }),
      { status: 'responded' },
      NOW
    );
    expect(answered).toEqual({ ...asked, respondedAt: NOW });
  });
});
