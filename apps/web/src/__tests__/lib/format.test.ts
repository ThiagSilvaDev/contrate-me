import { describe, expect, it } from 'vitest';
import {
  compareText,
  formatDayLongMonth,
  formatDayMonth,
  formatDayMonthTime,
  formatDayShortMonth,
  formatNumber,
  formatRelative,
  formatShortDate,
  formatTime
} from '../../lib/format.js';

// The cached formatters must print exactly what the `toLocale*` calls they replaced printed.
describe('pt-BR formatting', () => {
  const at = new Date(2026, 11, 15, 9, 5);

  it('matches the toLocale* output it replaces', () => {
    expect(formatNumber(12345)).toBe((12345).toLocaleString('pt-BR'));
    expect(formatShortDate(at)).toBe(at.toLocaleDateString('pt-BR'));
    expect(formatShortDate(at.toISOString())).toBe(at.toLocaleDateString('pt-BR'));
    expect(formatTime(at)).toBe(
      at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    );
    expect(formatDayMonthTime(at.toISOString())).toBe(
      at.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })
    );
    expect(formatDayMonth(at)).toBe(
      new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(at)
    );
    expect(formatDayShortMonth(at)).toBe(
      new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' }).format(at)
    );
    expect(formatDayLongMonth(at)).toBe(
      at.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
    );
    expect(formatDayLongMonth(at, { withYear: true })).toBe(
      at.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
    );
  });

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

  it('formats relative time and compares text the pt-BR way', () => {
    expect(formatRelative(-1, 'day')).toBe('ontem');
    expect(['Zebra', 'Árvore', 'abelha'].sort(compareText)).toEqual(['abelha', 'Árvore', 'Zebra']);
  });
});
