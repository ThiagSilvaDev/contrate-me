import {
  TIMELINE_EVIDENCE_PREFIX,
  normalizeLookupKey,
  normalizeSearchText,
  type FullProfile
} from '@vitfolio/shared';
import { containsEquivalentTerm, type Evidence } from './evidence-guard.js';

/**
 * Durations computed from the free-text profile dates, so the model does not do
 * date arithmetic (or guess today's date) when it assesses time requirements.
 * The timeline itself is context, never citable: its approximate durations must
 * not become résumé claims. `timelineEvidence` derives the citable part, whole
 * years that are a guaranteed lower bound.
 */

export interface ResumeMonth {
  year: number;
  /** 1–12, or null when the text gives only the year. */
  month: number | null;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  fev: 2,
  feb: 2,
  mar: 3,
  abr: 4,
  apr: 4,
  mai: 5,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  aug: 8,
  set: 9,
  sep: 9,
  out: 10,
  oct: 10,
  nov: 11,
  dez: 12,
  dec: 12
};

/** Reads dates such as "2023", "Mar 2023", "março de 2023", "03/2023" or "2023-03". */
export function parseResumeMonth(value: string): ResumeMonth | null {
  const text = normalizeSearchText(value);
  const yearMatch = text.match(/\b(?:19|20)\d{2}\b/);
  if (!yearMatch) return null;
  const year = Number(yearMatch[0]);

  const numeric = text.match(/\b\d{4}[-/.](\d{1,2})\b/) ?? text.match(/\b(\d{1,2})[-/.]\d{4}\b/);
  const numericMonth = numeric ? Number(numeric[1]) : NaN;
  if (numericMonth >= 1 && numericMonth <= 12) return { year, month: numericMonth };

  const named = (text.match(/[a-z]+/g) ?? [])
    .filter((word) => word.length >= 3)
    .map((word) => MONTHS[word.slice(0, 3)])
    .find((month) => month !== undefined);
  return { year, month: named ?? null };
}

/** Months since year 0; a year without a month counts as `fallbackMonth` (mid-year by default). */
function monthIndex({ year, month }: ResumeMonth, fallbackMonth = 7): number {
  return year * 12 + (month ?? fallbackMonth) - 1;
}

interface Interval {
  start: number;
  end: number;
  approximate: boolean;
}

interface DatedRecord {
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

/**
 * The record's span. A `conservative` span is a lower bound: a year-only start
 * counts from December and a year-only end up to January, so "2020 – 2023" spans
 * Dec 2020 – Jan 2023 and "2023 – 2023" spans nothing.
 */
function interval(record: DatedRecord, today: ResumeMonth, conservative = false): Interval | null {
  const start = parseResumeMonth(record.startDate);
  const end = record.isCurrent ? today : parseResumeMonth(record.endDate);
  if (!start || !end) return null;
  const startIndex = monthIndex(start, conservative ? 12 : 7);
  const endIndex = monthIndex(end, conservative ? 1 : 7);
  if (endIndex < startIndex) return null;
  return {
    start: startIndex,
    end: endIndex,
    approximate: start.month === null || end.month === null
  };
}

/** Inclusive month count: "Mar 2023 – Mar 2023" is one month. */
function months({ start, end }: Interval): number {
  return end - start + 1;
}

/** Months covered by at least one interval, so overlapping jobs are not counted twice. */
function unionMonths(intervals: Interval[]): number {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const next of sorted) {
    const last = merged.at(-1);
    if (last && next.start <= last.end + 1) last.end = Math.max(last.end, next.end);
    else merged.push({ ...next });
  }
  return merged.reduce((total, span) => total + months(span), 0);
}

function todayOf(now: Date): ResumeMonth {
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

/**
 * How long a record lasted, in months, in each way a person may tell it: with or without its
 * last month, and in whole years ("Mar 2019 – Dez 2021" is 33 or 34 months, or 2 years).
 * With only years on both dates, it is the years between them. Empty when the dates do not
 * settle it: a year against a month, no end, or a current record and no `now`.
 */
export function periodMonths(record: DatedRecord, now?: Date): number[] {
  const start = parseResumeMonth(record.startDate);
  const end = record.isCurrent ? now && todayOf(now) : parseResumeMonth(record.endDate);
  if (!start || !end || (start.month === null) !== (end.month === null)) return [];
  const passed = monthIndex(end) - monthIndex(start);
  if (passed < 0) return [];
  const counts = start.month === null ? [passed] : [passed, passed + 1];
  return [...new Set(counts.flatMap((count) => [count, count - (count % 12)]))].filter(Boolean);
}

export function profileTimeline(profile: FullProfile, now: Date) {
  const today = todayOf(now);
  const describe = (records: FullProfile['experiences'] | FullProfile['projects']) =>
    records.flatMap((record) => {
      const span = interval(record, today);
      return span
        ? [
            {
              id: record.id,
              durationMonths: months(span),
              ...(span.approximate ? { approximate: true } : {})
            }
          ]
        : [];
    });
  const experienceSpans = profile.experiences.flatMap((record) => {
    const span = interval(record, today);
    return span ? [span] : [];
  });
  return {
    referenceDate: [
      String(today.year).padStart(4, '0'),
      String(today.month).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('-'),
    experiences: describe(profile.experiences),
    projects: describe(profile.projects),
    totalExperienceMonths: unionMonths(experienceSpans),
    ...(experienceSpans.some(({ approximate }) => approximate) ? { totalApproximate: true } : {})
  };
}

export type ProfileTimeline = ReturnType<typeof profileTimeline>;

/** Id of the evidence item with the total professional experience. */
export const TIMELINE_TOTAL_EVIDENCE_ID = `${TIMELINE_EVIDENCE_PREFIX}total`;

interface TimelineExperience extends DatedRecord {
  role: string;
  bullets: { content: string }[];
}

/**
 * States whole years in both résumé languages, so the model copies the number in
 * the profile's language and the guard finds it either way.
 */
function yearsText(years: number, pt: string, en: string): string {
  return `${years} ${years === 1 ? 'ano' : 'anos'} ${pt} (${years} ${years === 1 ? 'year' : 'years'} ${en})`;
}

/** Whole years covered by the records, without counting overlaps twice; never rounded up. */
function wholeYears(records: DatedRecord[], today: ResumeMonth): number {
  const spans = records.flatMap((record) => interval(record, today, true) ?? []);
  return Math.floor(unionMonths(spans) / 12);
}

/** A readable id for a term, unique within the list. */
function termEvidenceId(term: string, used: Set<string>): string {
  const slug =
    normalizeSearchText(term)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'term';
  let id = `${TIMELINE_EVIDENCE_PREFIX}${slug}`;
  for (let n = 2; used.has(id); n += 1) id = `${TIMELINE_EVIDENCE_PREFIX}${slug}-${n}`;
  used.add(id);
  return id;
}

/**
 * Citable years of experience, computed from the experience dates: the total
 * (`timeline-total`) and, for each term, the experiences whose role or bullets
 * mention it or an equivalent spelling (see `equivalentTerms`). Years are floored
 * over conservative spans (see `interval`), so the number is a lower bound even
 * with year-only dates; anything under one year is left out. Projects are not professional experience and never count.
 * Only the summary may cite these items; bullets stay tied to their own record.
 */
export function timelineEvidence(
  profile: { experiences: TimelineExperience[] },
  now: Date,
  terms: string[]
): Evidence[] {
  const today = todayOf(now);
  const evidence: Evidence[] = [];
  const total = wholeYears(profile.experiences, today);
  if (total >= 1) {
    evidence.push({
      id: TIMELINE_TOTAL_EVIDENCE_ID,
      text: yearsText(total, 'de experiência profissional', 'of professional experience'),
      years: total
    });
  }
  const used = new Set([TIMELINE_TOTAL_EVIDENCE_ID]);
  const seen = new Set<string>();
  for (const term of terms) {
    const key = normalizeLookupKey(term);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const records = profile.experiences.filter(({ role, bullets }) =>
      containsEquivalentTerm([role, ...bullets.map(({ content }) => content)].join(' '), term)
    );
    const years = wholeYears(records, today);
    if (years < 1) continue;
    evidence.push({
      id: termEvidenceId(term, used),
      text: yearsText(
        years,
        `de experiência com ${term.trim()}`,
        `of experience with ${term.trim()}`
      ),
      years
    });
  }
  return evidence;
}
