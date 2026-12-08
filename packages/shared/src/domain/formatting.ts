export interface FormatPeriodOptions {
  isCurrent?: boolean;
  currentLabel?: string;
  separator?: string;
}

export function normalizeSearchText(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function normalizeLookupKey(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function prettyUrlLabel(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '');
}

export function formatPeriod(
  startDate?: string,
  endDate?: string,
  options: FormatPeriodOptions = {}
): string {
  const { isCurrent = false, currentLabel = 'Atual', separator = ' – ' } = options;
  const start = (startDate ?? '').trim();
  const end = isCurrent ? currentLabel : (endDate ?? '').trim();
  if (start && end) return `${start}${separator}${end}`;
  return start || end;
}
