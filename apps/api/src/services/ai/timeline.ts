import { normalizeSearchText, type FullProfile } from '@contrate-me/shared';

/**
 * Durations computed from the free-text profile dates, so the model does not do
 * date arithmetic (or guess today's date) when it assesses time requirements.
 * The timeline is sent beside the profile, not inside it: it is never evidence
 * a rewrite may cite, because approximate durations must not become résumé claims.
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

/** Months since year 0; a year without a month counts as mid-year. */
function monthIndex({ year, month }: ResumeMonth): number {
  return year * 12 + (month ?? 7) - 1;
}

interface Interval {
  start: number;
  end: number;
  approximate: boolean;
}

function interval(
  record: { startDate: string; endDate: string; isCurrent: boolean },
  today: ResumeMonth
): Interval | null {
  const start = parseResumeMonth(record.startDate);
  const end = record.isCurrent ? today : parseResumeMonth(record.endDate);
  if (!start || !end) return null;
  const startIndex = monthIndex(start);
  const endIndex = monthIndex(end);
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

export function profileTimeline(profile: FullProfile, now: Date) {
  const today: ResumeMonth = { year: now.getFullYear(), month: now.getMonth() + 1 };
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
