import type { ApplicationSummary } from '../schemas/application.js';
import type { ApplicationSource, ApplicationTracking } from '../schemas/tracking.js';
import { applicationStage } from './application-stage.js';
import { matchTier, type MatchTier } from './match.js';

/**
 * Every number shown on the overview and performance pages (defined in DOMAIN §4.11).
 * Pure: `now` comes from the caller, and days follow the time zone of whoever runs it, which
 * is the user's own in the browser.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Applications a rate needs before it is shown as a percentage or compared with another. */
export const MIN_RATE_SAMPLE = 10;
/** Replies with a usable time needed before the median is shown. */
export const MIN_MEDIAN_SAMPLE = 3;
/** An application sent more than this many days ago without a reply deserves a follow-up. */
export const FOLLOW_UP_AFTER_DAYS = 7;
/** Full days after an interview was registered before asking about the next steps. */
export const INTERVIEW_FOLLOW_UP_AFTER_DAYS = 1;

/** A period of whole days that ends today; null is everything. */
export type MetricPeriod = 30 | 90 | null;

type Tracked = Pick<ApplicationSummary, 'tracking'>;

/**
 * When the company first answered. A rejection is an answer too, even if the user never
 * registered a reply before it; "no response" and "withdrawn" are not.
 */
export function replyAt(tracking: ApplicationTracking): string | null {
  return tracking.respondedAt ?? (tracking.outcome === 'rejected' ? tracking.outcomeAt : null);
}

const wasSent = ({ tracking }: Tracked) => Boolean(tracking.submittedAt);
const gotReply = ({ tracking }: Tracked) => Boolean(replyAt(tracking));
const gotInterview = ({ tracking }: Tracked) => Boolean(tracking.interviewAt);
const gotOffer = ({ tracking }: Tracked) => Boolean(tracking.offerAt);
const isWaiting = (item: Tracked) => wasSent(item) && !gotReply(item) && !item.tracking.outcome;

/** How many of a group reached something. */
export interface Rate {
  count: number;
  total: number;
  /** Null while the group is smaller than `MIN_RATE_SAMPLE`: show only the counts. */
  percent: number | null;
}

export function rateOf(count: number, total: number): Rate {
  return {
    count,
    total,
    percent: total >= MIN_RATE_SAMPLE ? Math.round((count / total) * 100) : null
  };
}

/** Midnight in the local time zone, `offset` days away from the day of `date`. */
function localDay(date: Date, offset = 0): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

/**
 * Applications sent in the last `period` days, today included, or in the ones just before
 * them. No upper bound: a server clock slightly ahead must not hide what was just sent.
 */
function sentIn<T extends Tracked>(
  items: readonly T[],
  period: MetricPeriod,
  now: Date,
  { previous = false } = {}
): T[] {
  if (period === null) return previous ? [] : items.filter(wasSent);
  const start = localDay(now, 1 - period).getTime();
  const previousStart = localDay(now, 1 - 2 * period).getTime();
  return items.filter(({ tracking }) => {
    const sentAt = Date.parse(tracking.submittedAt ?? '');
    return previous ? sentAt >= previousStart && sentAt < start : sentAt >= start;
  });
}

/**
 * Median days between the registered send and the first reply. A move straight to a later
 * stage fills both dates with the same instant, which says nothing about the wait.
 */
function medianReplyDays(sent: readonly Tracked[]): number | null {
  const waits = sent
    .map(
      ({ tracking }) =>
        (Date.parse(replyAt(tracking) ?? '') - Date.parse(tracking.submittedAt ?? '')) / DAY_MS
    )
    .filter((days) => days > 0)
    .sort((a, b) => a - b);
  if (waits.length < MIN_MEDIAN_SAMPLE) return null;
  const middle = Math.floor(waits.length / 2);
  return waits.length % 2 ? waits[middle]! : (waits[middle - 1]! + waits[middle]!) / 2;
}

/** What came of a group of sent applications. */
export interface SentResults {
  sent: number;
  replies: Rate;
  interviews: Rate;
}

function resultsOf(sent: readonly Tracked[]): SentResults {
  return {
    sent: sent.length,
    replies: rateOf(sent.filter(gotReply).length, sent.length),
    interviews: rateOf(sent.filter(gotInterview).length, sent.length)
  };
}

export interface SearchResults extends SentResults {
  /** Sent, with no reply and not closed. */
  waiting: number;
  offers: number;
  /** Interviews over replies and offers over interviews; sent to reply is `replies`. */
  replyToInterview: Rate;
  interviewToOffer: Rate;
  medianReplyDays: number | null;
  /** The period just before, when both have enough applications to be compared. */
  previous: SentResults | null;
}

/**
 * Results of the applications sent in a period. An application counts in every stage it
 * reached, whatever happened to it afterwards.
 */
export function searchResults(
  items: readonly Tracked[],
  period: MetricPeriod,
  now: Date
): SearchResults {
  const sent = sentIn(items, period, now);
  const results = resultsOf(sent);
  const offers = sent.filter(gotOffer).length;
  const previous = resultsOf(sentIn(items, period, now, { previous: true }));
  return {
    ...results,
    waiting: sent.filter(isWaiting).length,
    offers,
    replyToInterview: rateOf(results.interviews.count, results.replies.count),
    interviewToOffer: rateOf(offers, results.interviews.count),
    medianReplyDays: medianReplyDays(sent),
    previous: Math.min(results.sent, previous.sent) >= MIN_RATE_SAMPLE ? previous : null
  };
}

export interface SourceResults extends SentResults {
  /** Null groups the applications without one. */
  source: ApplicationSource | null;
}

/** Results of the period by where the job was found: most used first, unknown last. */
export function resultsBySource(
  items: readonly Pick<ApplicationSummary, 'tracking' | 'source'>[],
  period: MetricPeriod,
  now: Date
): SourceResults[] {
  const sent = sentIn(items, period, now);
  // An API older than the field leaves it out, and the web app does not validate answers.
  const sourceOf = (item: Pick<ApplicationSummary, 'source'>) => item.source ?? null;
  return [...new Set(sent.map(sourceOf))]
    .map((source) => ({ source, ...resultsOf(sent.filter((item) => sourceOf(item) === source)) }))
    .sort(
      (a, b) =>
        Number(a.source === null) - Number(b.source === null) ||
        b.sent - a.sent ||
        b.replies.count - a.replies.count
    );
}

/** Replies among every sent application with a score, by match tier, best tier first. */
export function repliesByMatchTier(
  items: readonly Pick<ApplicationSummary, 'tracking' | 'matchScore'>[]
): { tier: MatchTier; replies: Rate }[] {
  return (['high', 'good', 'partial'] as const).map((tier) => {
    const sent = items.filter(
      (item) => wasSent(item) && item.matchScore !== null && matchTier(item.matchScore) === tier
    );
    return { tier, replies: rateOf(sent.filter(gotReply).length, sent.length) };
  });
}

/** Local calendar days between two dates, as people count them: last night is one day ago. */
function calendarDays(since: Date, now: Date): number {
  // Rounded, because a day has 23 or 25 hours when daylight saving time changes.
  return Math.max(0, Math.round((+localDay(now) - +localDay(since)) / DAY_MS));
}

/** Applications added and sent in each of the last eight weeks, which start on Monday. */
export function weeklyActivity(
  items: readonly Pick<ApplicationSummary, 'tracking' | 'createdAt'>[],
  now: Date
): { start: Date; count: number; submitted: number }[] {
  const monday = localDay(now, -((now.getDay() + 6) % 7));
  const created = items.map(({ createdAt }) => Date.parse(createdAt));
  const submitted = items.map(({ tracking }) => Date.parse(tracking.submittedAt ?? ''));

  return Array.from({ length: 8 }, (_, index) => {
    const start = localDay(monday, (index - 7) * 7);
    const end = localDay(start, 7);
    const inWeek = (date: number) => date >= +start && date < +end;
    return {
      start,
      count: created.filter(inWeek).length,
      submitted: submitted.filter(inWeek).length
    };
  });
}

/** What the user can do about an application now, from what matters most to least. */
const NEXT_ACTIONS = [
  // The closest to an offer.
  'interview-follow-up',
  // Ready, and worth nothing until it is sent.
  'submit',
  'follow-up',
  'review',
  'generate'
] as const;
export type NextActionKind = (typeof NEXT_ACTIONS)[number];

export interface NextAction<T> {
  kind: NextActionKind;
  item: T;
  /** Local calendar days waiting; 0 is today. */
  days: number;
}

type Actionable = Pick<ApplicationSummary, 'status' | 'tracking' | 'updatedAt'>;

function actionOf(item: Actionable): { kind: NextActionKind; since: string } | null {
  const { tracking, updatedAt } = item;
  switch (applicationStage(item)) {
    case 'interview':
      return { kind: 'interview-follow-up', since: tracking.interviewAt! };
    case 'submitted':
      return { kind: 'follow-up', since: tracking.submittedAt! };
    // Tracking moves do not touch `updatedAt`, so for a résumé it is the last change made to it.
    case 'ready':
      return { kind: 'submit', since: updatedAt };
    case 'reviewing':
      return { kind: 'review', since: updatedAt };
    case 'analyzed':
      return { kind: 'generate', since: updatedAt };
    default:
      return null;
  }
}

/** The applications that need the user, the longest wait first within each kind of action. */
export function nextActions<T extends Actionable>(items: readonly T[], now: Date): NextAction<T>[] {
  return items
    .flatMap((item) => {
      const action = actionOf(item);
      if (!action) return [];
      const since = new Date(action.since);
      const elapsed = (now.getTime() - since.getTime()) / DAY_MS;
      if (action.kind === 'follow-up' && !(elapsed > FOLLOW_UP_AFTER_DAYS)) return [];
      if (action.kind === 'interview-follow-up' && !(elapsed >= INTERVIEW_FOLLOW_UP_AFTER_DAYS)) {
        return [];
      }
      return [{ kind: action.kind, item, days: calendarDays(since, now), elapsed }];
    })
    .sort(
      (a, b) => NEXT_ACTIONS.indexOf(a.kind) - NEXT_ACTIONS.indexOf(b.kind) || b.elapsed - a.elapsed
    )
    .map(({ kind, item, days }) => ({ kind, item, days }));
}
