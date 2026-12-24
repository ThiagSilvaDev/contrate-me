import { describe, expect, it } from 'vitest';
import {
  formatDayLongMonth,
  formatDayMonth,
  formatDayMonthTime,
  formatDayShortMonth,
  formatRelative,
  formatShortDate,
  formatTime
} from '../../lib/format.js';

describe('pt-BR formatting', () => {
  it('returns an empty string for an invalid date instead of throwing', () => {
    const helpers = [
      formatShortDate,
      formatDayMonth,
      formatDayShortMonth,
      formatDayMonthTime,
      formatTime,
      formatDayLongMonth,
      (value: string | number | Date) => formatDayLongMonth(value, { withYear: true })
    ];
    for (const format of helpers) {
      expect(format('not a date')).toBe('');
      expect(format(new Date(Number.NaN))).toBe('');
      expect(format(Number.NaN)).toBe('');
    }
  });

  it('formats relative time the pt-BR way', () => {
    expect(formatRelative(-1, 'day')).toBe('ontem');
  });
});
