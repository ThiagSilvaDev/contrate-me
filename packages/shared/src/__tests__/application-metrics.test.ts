import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EMPTY_TRACKING,
  nextActions,
  rateOf,
  repliesByMatchTier,
  replyAt,
  resultsBySource,
  searchResults,
  trackingReminder,
  weeklyActivity,
  type ApplicationSummary,
  type ApplicationTracking
} from '../index.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Local noon, so a day more or less never crosses midnight by accident. */
const NOW = new Date(2026, 10, 27, 12);
const daysAgo = (days: number) => new Date(+NOW - days * DAY_MS).toISOString();

let count = 0;

function application(
  tracking: Partial<ApplicationTracking> = {},
  overrides: Partial<ApplicationSummary> = {}
): ApplicationSummary {
  const id = `app-${++count}`;
  return {
    id,
    jobUrl: null,
    jobTitle: `Vaga ${id}`,
    companyName: '',
    matchScore: null,
    pageCount: null,
    densityPreset: 'normal',
    modelUsed: 'deepseek-flash',
    reasoningUsed: 'off',
    status: 'generated',
    hasPdf: true,
    tracking: { ...EMPTY_TRACKING, ...tracking },
    source: null,
    createdAt: daysAgo(100),
    updatedAt: daysAgo(100),
    ...overrides
  };
}

/** `total` applications sent five days ago, of which the first `replied` got a reply. */
const sentBatch = (total: number, replied: number, days = 5) =>
  Array.from({ length: total }, (_, index) =>
    application({
      submittedAt: daysAgo(days),
      respondedAt: index < replied ? daysAgo(days - 2) : null
    })
  );

afterEach(() => vi.unstubAllEnvs());

describe('replyAt', () => {
  it('takes a rejection as an answer, without replacing a reply registered before it', () => {
    const sent = { ...EMPTY_TRACKING, submittedAt: daysAgo(9) };
    const rejected = { ...sent, outcome: 'rejected' as const, outcomeAt: daysAgo(2) };
    expect(replyAt(rejected)).toBe(daysAgo(2));
    expect(replyAt({ ...rejected, respondedAt: daysAgo(6) })).toBe(daysAgo(6));
  });

  it('does not take silence or giving up as an answer', () => {
    const closed = { ...EMPTY_TRACKING, submittedAt: daysAgo(9), outcomeAt: daysAgo(2) };
    expect(replyAt({ ...closed, outcome: 'no_response' })).toBeNull();
    expect(replyAt({ ...closed, outcome: 'withdrawn' })).toBeNull();
    expect(replyAt(EMPTY_TRACKING)).toBeNull();
  });
});

describe('rateOf', () => {
  it('gives a percentage only from ten applications on', () => {
    expect(rateOf(3, 9)).toEqual({ count: 3, total: 9, percent: null });
    expect(rateOf(3, 10)).toEqual({ count: 3, total: 10, percent: 30 });
    expect(rateOf(0, 0).percent).toBeNull();
  });
});

describe('searchResults', () => {
  it('has nothing to say without sent applications', () => {
    const empty = {
      sent: 0,
      waiting: 0,
      offers: 0,
      replies: { count: 0, total: 0, percent: null },
      medianReplyDays: null,
      previous: null
    };
    expect(searchResults([], 30, NOW)).toMatchObject(empty);
    // A résumé that was only generated never enters a denominator.
    expect(searchResults([application()], null, NOW)).toMatchObject(empty);
  });

  it('counts every stage an application reached, even if it was rejected later', () => {
    const items = [
      application({
        submittedAt: daysAgo(20),
        respondedAt: daysAgo(15),
        interviewAt: daysAgo(12),
        outcome: 'rejected',
        outcomeAt: daysAgo(3)
      }),
      application({
        submittedAt: daysAgo(20),
        respondedAt: daysAgo(18),
        interviewAt: daysAgo(10),
        offerAt: daysAgo(4),
        outcome: 'withdrawn',
        outcomeAt: daysAgo(2)
      }),
      // Rejected without a registered reply: a reply, but not an interview.
      application({ submittedAt: daysAgo(8), outcome: 'rejected', outcomeAt: daysAgo(1) }),
      application({ submittedAt: daysAgo(8), outcome: 'no_response', outcomeAt: daysAgo(1) }),
      application({ submittedAt: daysAgo(1) })
    ];
    expect(searchResults(items, 30, NOW)).toMatchObject({
      sent: 5,
      waiting: 1,
      offers: 1,
      replies: { count: 3, total: 5 },
      interviews: { count: 2, total: 5 },
      replyToInterview: { count: 2, total: 3 },
      interviewToOffer: { count: 1, total: 2 }
    });
  });

  it('starts the period at local midnight, today included', () => {
    const at = (day: number, hour: number, minute = 0) =>
      application({ submittedAt: new Date(2026, 9, day, hour, minute).toISOString() });
    // 30 days ending on 27 November start on 29 October.
    const items = [at(28, 23, 59), at(29, 0, 0)];
    expect(searchResults(items, 30, NOW).sent).toBe(1);
    expect(searchResults(items, 90, NOW).sent).toBe(2);
    expect(searchResults(items, null, NOW).sent).toBe(2);
  });

  it('follows the time zone of the person, not UTC', () => {
    const sent = [application({ submittedAt: '2026-10-29T01:00:00.000Z' })];
    const now = new Date('2026-11-27T15:00:00.000Z');
    vi.stubEnv('TZ', 'UTC');
    expect(searchResults(sent, 30, now).sent).toBe(1);
    // In São Paulo it was still 28 October, one day before the period.
    vi.stubEnv('TZ', 'America/Sao_Paulo');
    expect(searchResults(sent, 30, now).sent).toBe(0);
  });

  it('keeps what was just sent when the server clock is slightly ahead', () => {
    const items = [application({ submittedAt: new Date(+NOW + 60_000).toISOString() })];
    expect(searchResults(items, 30, NOW)).toMatchObject({ sent: 1, waiting: 1 });
  });

  it('compares with the previous period only when both have enough applications', () => {
    const current = sentBatch(10, 4);
    const before = sentBatch(12, 3, 40);
    expect(searchResults([...current, ...before], 30, NOW).previous).toMatchObject({
      sent: 12,
      replies: { count: 3, total: 12, percent: 25 }
    });
    expect(searchResults([...current, ...before.slice(0, 9)], 30, NOW).previous).toBeNull();
    expect(searchResults([...current.slice(0, 9), ...before], 30, NOW).previous).toBeNull();
    // Everything has no period before it.
    expect(searchResults([...current, ...before], null, NOW).previous).toBeNull();
  });

  describe('median time to the first reply', () => {
    const replied = (days: number) =>
      application({ submittedAt: daysAgo(20), respondedAt: daysAgo(20 - days) });
    const median = (items: ApplicationSummary[]) => searchResults(items, 30, NOW).medianReplyDays;

    it('takes the middle wait, a rejection included', () => {
      const rejected = application({
        submittedAt: daysAgo(20),
        outcome: 'rejected',
        outcomeAt: daysAgo(10)
      });
      expect(median([replied(2), replied(4), rejected])).toBe(4);
      expect(median([replied(2), replied(4), replied(6), rejected])).toBe(5);
    });

    it('needs three usable waits and ignores dates filled at the same instant', () => {
      expect(median([replied(2), replied(4)])).toBeNull();
      expect(median([replied(2), replied(4), replied(0), replied(0)])).toBeNull();
      expect(median([replied(2), replied(4), replied(6), replied(0), replied(0)])).toBe(4);
    });
  });
});

describe('resultsBySource', () => {
  it('groups what was sent in the period, the unknown source last', () => {
    const from = (source: ApplicationSummary['source'], tracking: Partial<ApplicationTracking>) =>
      application(tracking, { source });
    const sent = { submittedAt: daysAgo(10) };
    const interview = { ...sent, respondedAt: daysAgo(6), interviewAt: daysAgo(2) };
    const items = [
      from(null, sent),
      from(null, sent),
      from(null, sent),
      from('gupy', sent),
      from('linkedin', interview),
      from('linkedin', { ...sent, outcome: 'rejected', outcomeAt: daysAgo(1) }),
      from('referral', { submittedAt: daysAgo(60) }),
      from('catho', {})
    ];
    expect(
      resultsBySource(items, 30, NOW).map(({ source, sent, replies, interviews }) => [
        source,
        sent,
        replies.count,
        interviews.count
      ])
    ).toEqual([
      ['linkedin', 2, 2, 1],
      ['gupy', 1, 0, 0],
      [null, 3, 0, 0]
    ]);
    expect(resultsBySource([], null, NOW)).toEqual([]);
  });

  it('counts an application without the field, from an older API, as unknown', () => {
    const sent = { submittedAt: daysAgo(10) };
    const old = application(sent) as Partial<ApplicationSummary>;
    delete old.source;
    const items = [
      old as ApplicationSummary,
      application(sent),
      application(sent, { source: 'gupy' })
    ];
    expect(resultsBySource(items, 30, NOW).map(({ source, sent }) => [source, sent])).toEqual([
      ['gupy', 1],
      [null, 2]
    ]);
  });
});

describe('repliesByMatchTier', () => {
  it('counts replies of sent applications with a score, by tier', () => {
    const scored = (matchScore: number | null, tracking: Partial<ApplicationTracking>) =>
      application(tracking, { matchScore });
    const sent = { submittedAt: daysAgo(200) };
    const tiers = repliesByMatchTier([
      scored(80, { ...sent, respondedAt: daysAgo(190) }),
      scored(92, sent),
      scored(79, { ...sent, outcome: 'rejected', outcomeAt: daysAgo(190) }),
      scored(20, sent),
      scored(95, {}),
      scored(null, { ...sent, respondedAt: daysAgo(190) })
    ]);
    expect(tiers).toEqual([
      { tier: 'high', replies: { count: 1, total: 2, percent: null } },
      { tier: 'good', replies: { count: 1, total: 1, percent: null } },
      { tier: 'partial', replies: { count: 0, total: 1, percent: null } }
    ]);
  });
});

describe('weeklyActivity', () => {
  it('uses local weeks that start on Monday', () => {
    const items = [14, 20, 21, 22, 23, 27].map((day) =>
      application(
        { submittedAt: day === 14 ? new Date(2026, 10, 24, 10).toISOString() : null },
        { createdAt: new Date(2026, 10, day, 10).toISOString() }
      )
    );
    const weeks = weeklyActivity(items, NOW);
    expect(weeks.map(({ count }) => count)).toEqual([0, 0, 0, 0, 0, 1, 3, 2]);
    expect(weeks.map(({ submitted }) => submitted)).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(weeks.at(-1)!.start).toEqual(new Date(2026, 10, 23));
  });
});

describe('nextActions', () => {
  const kinds = (items: ApplicationSummary[]) =>
    nextActions(items, NOW).map(({ kind, days }) => [kind, days]);
  const sent = (days: number, tracking: Partial<ApplicationTracking> = {}) =>
    application({ submittedAt: daysAgo(days), ...tracking });
  /** An interview registered a few days ago, with its date or without one. */
  const interview = (days: number | null, tracking: Partial<ApplicationTracking> = {}) =>
    sent(40, {
      respondedAt: daysAgo(35),
      interviewAt: daysAgo(5),
      interviewDate: days === null ? null : daysAgo(days),
      ...tracking
    });

  it('goes from the interviews to the drafts, the nearest or the oldest first', () => {
    const draft = (status: ApplicationSummary['status'], days: number) =>
      application({}, { status, updatedAt: daysAgo(days) });
    expect(
      kinds([
        draft('analyzed', 30),
        draft('reviewing', 2),
        sent(20, { respondedAt: daysAgo(8) }),
        sent(9.5),
        sent(21),
        draft('generated', 0.1),
        draft('generated', 3),
        interview(2),
        interview(6),
        interview(-9),
        interview(-1)
      ])
    ).toEqual([
      ['interview', 1],
      ['interview', 9],
      ['interview-follow-up', 6],
      ['interview-follow-up', 2],
      ['submit', 3],
      ['submit', 0],
      ['follow-up', 21],
      ['follow-up', 9],
      ['check-in', 8],
      ['review', 2],
      ['generate', 30]
    ]);
  });

  it('asks for news a week after the send, while there is no reply', () => {
    expect(kinds([sent(6)])).toEqual([]);
    expect(kinds([sent(7)])).toEqual([['follow-up', 7]]);
    expect(kinds([sent(7, { respondedAt: daysAgo(1) })])).toEqual([]);
  });

  it('counts the wait in local calendar days, as people do', () => {
    const now = new Date(2026, 10, 27, 9);
    const at = (day: number, hour: number) => new Date(2026, 10, day, hour).toISOString();
    const days = (item: ApplicationSummary) => nextActions([item], now)[0]?.days;
    // Ten hours ago, but yesterday.
    expect(days(application({}, { updatedAt: at(26, 23) }))).toBe(1);
    expect(days(application({}, { updatedAt: at(27, 0) }))).toBe(0);
    // A week later is the same day of the week, whatever the hour.
    expect(days(application({ submittedAt: at(20, 10) }))).toBe(7);
    expect(days(application({ submittedAt: at(21, 0) }))).toBeUndefined();
    // A server clock slightly ahead must not count backwards.
    expect(days(application({}, { updatedAt: at(28, 0) }))).toBe(0);
  });

  it('keeps an interview ahead in sight and asks how it went on the next day', () => {
    expect(kinds([interview(-0.1)])).toEqual([['interview', 0]]);
    expect(kinds([interview(0.1)])).toEqual([]);
    expect(kinds([interview(1)])).toEqual([['interview-follow-up', 1]]);
    // Without a date, or from an API older than the field, the registration counts.
    expect(kinds([interview(null)])).toEqual([['interview-follow-up', 5]]);
    const old = interview(null);
    delete (old.tracking as Partial<ApplicationTracking>).interviewDate;
    expect(kinds([old])).toEqual([['interview-follow-up', 5]]);
  });

  it('starts the wait again when the user asks for news', () => {
    expect(kinds([sent(20, { followedUpAt: daysAgo(2) })])).toEqual([]);
    expect(kinds([sent(20, { followedUpAt: daysAgo(7) })])).toEqual([['check-in', 7]]);
    expect(kinds([interview(12, { followedUpAt: daysAgo(3) })])).toEqual([]);
    // Asked before the interview: it says nothing about how that went.
    expect(kinds([interview(2, { followedUpAt: daysAgo(9) })])).toEqual([
      ['interview-follow-up', 2]
    ]);
  });

  it('asks what happened after a week of silence, even with an offer', () => {
    const replied = (days: number) => sent(40, { respondedAt: daysAgo(days) });
    expect(kinds([replied(6), replied(7)])).toEqual([['check-in', 7]]);
    expect(kinds([interview(20, { offerAt: daysAgo(10) })])).toEqual([['check-in', 10]]);
  });

  it('waits for the day the user chose, except for an interview ahead', () => {
    const until = (days: number) => ({ remindAt: daysAgo(-days) });
    expect(kinds([sent(20, until(1))])).toEqual([]);
    expect(kinds([sent(20, until(0))])).toEqual([['follow-up', 20]]);
    // A date chosen for an earlier step never brings a later reminder forward.
    expect(kinds([sent(3, until(-1))])).toEqual([]);
    expect(kinds([interview(-2, until(5))])).toEqual([['interview', 2]]);
  });

  it('leaves closed applications and failures out, whatever the résumé status', () => {
    const closed = (outcome: ApplicationTracking['outcome']) =>
      interview(20, { outcome, outcomeAt: daysAgo(10) });
    expect(
      kinds([
        closed('accepted'),
        closed('rejected'),
        closed('no_response'),
        application({ outcome: 'withdrawn', outcomeAt: daysAgo(3) }),
        application({}, { status: 'failed' }),
        application({}, { status: 'draft' })
      ])
    ).toEqual([]);
    // A résumé reworked after it was sent is still waiting for the company, not for a review.
    expect(kinds([application({ submittedAt: daysAgo(12) }, { status: 'reviewing' })])).toEqual([
      ['follow-up', 12]
    ]);
    expect(nextActions([], NOW)).toEqual([]);
  });
});

describe('trackingReminder', () => {
  const day = (item: ApplicationSummary) => trackingReminder(item, NOW)?.from;

  it('says from which day a sent application needs the user again', () => {
    expect(day(application({ submittedAt: daysAgo(0) }))).toEqual(new Date(2026, 11, 4));
    expect(day(application({ submittedAt: daysAgo(9), followedUpAt: daysAgo(1) }))).toEqual(
      new Date(2026, 11, 3)
    );
    const remindAt = new Date(2026, 11, 20).toISOString();
    expect(day(application({ submittedAt: daysAgo(9), remindAt }))).toEqual(new Date(2026, 11, 20));
  });

  it('has nothing to ask before the send and after the end', () => {
    expect(day(application())).toBeUndefined();
    expect(
      day(application({ submittedAt: daysAgo(9), outcome: 'accepted', outcomeAt: daysAgo(1) }))
    ).toBeUndefined();
  });
});
