/**
 * Number, date and text formatting for the interface, always in pt-BR. The `Intl`
 * formatters are built once and reused: creating one per call is costly in lists
 * and charts. Each helper gives the same output as the `toLocale*` call it replaces,
 * except for an invalid date: `Intl.DateTimeFormat#format` throws on one, so the date
 * helpers return an empty string instead of breaking the render.
 */

const LOCALE = 'pt-BR';

const integerFormat = new Intl.NumberFormat(LOCALE);
const decimal2Format = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
const percentFormat = new Intl.NumberFormat(LOCALE, {
  style: 'percent',
  maximumFractionDigits: 1
});
const shortDateFormat = new Intl.DateTimeFormat(LOCALE);
const dayMonthFormat = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit' });
const dayShortMonthFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' });
const dayMonthTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit'
});
const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });
const dayLongMonthFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long' });
const dayLongMonthYearFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'long',
  year: 'numeric'
});
const relativeTimeFormat = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
const collator = new Intl.Collator(LOCALE);

type DateInput = Date | string | number;
const toDate = (value: DateInput) => (value instanceof Date ? value : new Date(value));

/** Formats a valid date, or returns '' for an invalid one. */
function formatDate(format: Intl.DateTimeFormat, value: DateInput): string {
  const date = toDate(value);
  return Number.isNaN(date.getTime()) ? '' : format.format(date);
}

/** "12.345". */
export function formatNumber(value: number): string {
  return integerFormat.format(value);
}

/** "1,23" (fixed two decimal places in pt-BR). */
export function formatDecimal(value: number): string {
  return decimal2Format.format(value);
}

/** "12,5%" for a ratio in [0, 1]. */
export function formatPercent(ratio: number): string {
  return percentFormat.format(ratio);
}

/** "15/12/2026". */
export function formatShortDate(value: DateInput): string {
  return formatDate(shortDateFormat, value);
}

/** "15/12". */
export function formatDayMonth(value: DateInput): string {
  return formatDate(dayMonthFormat, value);
}

/** "15 de dez.". */
export function formatDayShortMonth(value: DateInput): string {
  return formatDate(dayShortMonthFormat, value);
}

/** "15/12, 10:30". */
export function formatDayMonthTime(value: DateInput): string {
  return formatDate(dayMonthTimeFormat, value);
}

/** "10:30". */
export function formatTime(value: DateInput): string {
  return formatDate(timeFormat, value);
}

/** "15 de dezembro", with the year ("15 de dezembro de 2025") when asked for. */
export function formatDayLongMonth(value: DateInput, { withYear = false } = {}): string {
  return formatDate(withYear ? dayLongMonthYearFormat : dayLongMonthFormat, value);
}

/** "há 2 dias", "ontem", "amanhã". */
export function formatRelative(value: number, unit: Intl.RelativeTimeFormatUnit): string {
  return relativeTimeFormat.format(value, unit);
}

/** Orders text as a pt-BR reader expects (accents next to their letter). */
export function compareText(a: string, b: string): number {
  return collator.compare(a, b);
}
