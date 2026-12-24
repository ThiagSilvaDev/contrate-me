import { normalizeSearchText } from './formatting.js';

/*
 * The dates of a résumé are free text ("Mar 2021", "03/21", "2019"). These helpers read what
 * they say, so two spellings of one date can be compared.
 */

export interface ResumeMonth {
  year: number;
  /** 1–12, or null when the text gives only the year. */
  month: number | null;
}

const MONTHS: Readonly<Record<string, number>> = {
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
/** A whole name of a month or its short form: two digits after any other word are no year. */
export const MONTH_NAME =
  'jan(?:eiro|uary)?|fev(?:ereiro)?|feb(?:ruary)?|mar(?:[cç]o|ch)?|abr(?:il)?|apr(?:il)?|mai(?:o)?|may|jun(?:ho|e)?|jul(?:ho|y)?|ago(?:sto)?|aug(?:ust)?|set(?:embro)?|sept?(?:ember)?|out(?:ubro)?|oct(?:ober)?|nov(?:embro|ember)?|dez(?:embro)?|dec(?:ember)?';
/** Below it a two-digit year is of this century. */
const CENTURY_PIVOT = 50;

/** What follows the day in "March 14th". */
export const ORDINAL = '(?:st|nd|rd|th)(?![a-z])';

const DATES = new RegExp(
  [
    // The day of "March 12, 2019" is not a year.
    `(?<![a-z\\d])(${MONTH_NAME})\\.?(?: \\d{1,2}(?:${ORDINAL})?(?=,? (?:19|20)\\d{2}(?!\\d)))?,? ?(?:(?:de|of) |[/'’.-] ?)?((?:19|20)\\d{2}|\\d{2})(?!\\d|${ORDINAL}|[/.,:]\\d| ?%| (?!(?:a|ate|to|until) )[a-z])`,
    // "10-12" and "9.25" are a range and a number; "03/21" and "15-03-21" are dates.
    `(?<![\\d/.-])(?!\\d{1,2}[.-]\\d{2}(?!\\d|[/.-]\\d))(?:\\d{1,2}[/.-])?(\\d{1,2})[/.-]((?:19|20)\\d{2}|\\d{2})(?![\\d%]|[/.,-]\\d)`,
    `(?<!\\d)((?:19|20)\\d{2})[/.-](\\d{1,2})(?!\\d)`,
    `(?<!\\d)((?:19|20)\\d{2})(?!\\d)`
  ].join('|'),
  'g'
);

function readYear(written: string): number {
  const value = Number(written);
  if (written.length === 4) return value;
  return value + (value < CENTURY_PIVOT ? 2000 : 1900);
}

/** Every date written in a text, in order: "Mar 2021 - 08/23" has two. */
export function findResumeMonths(text: string): ResumeMonth[] {
  return [...normalizeSearchText(text).matchAll(DATES)].flatMap((match): ResumeMonth[] => {
    const [, name, nameYear, before, beforeYear, afterYear, after, year] = match;
    if (name) return [{ year: readYear(nameYear!), month: MONTHS[name.slice(0, 3)]! }];
    if (year) return [{ year: readYear(year), month: null }];
    const month = Number(before ?? after);
    const known = month >= 1 && month <= 12 ? month : null;
    const written = beforeYear ?? afterYear!;
    // "45/98" is not a date at all.
    return known || written.length === 4 ? [{ year: readYear(written), month: known }] : [];
  });
}

/** Reads dates such as "2023", "Mar 2023", "março de 2023", "03/2023", "2023-03" or "mar/23". */
export function parseResumeMonth(value: string): ResumeMonth | null {
  const text = normalizeSearchText(value);
  const yearMatch = text.match(/\b(?:19|20)\d{2}\b/);
  if (!yearMatch) return findResumeMonths(text)[0] ?? null;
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

/** Whether two dates can be the same one: "2021" is "Mar 2021", which is not "Set 2021". */
export function isSameMonth(a: ResumeMonth, b: ResumeMonth): boolean {
  return a.year === b.year && (a.month === null || b.month === null || a.month === b.month);
}
