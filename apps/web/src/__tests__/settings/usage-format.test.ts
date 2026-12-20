import { describe, expect, it } from 'vitest';
import {
  currentMonthRange,
  formatApplicationCostLine,
  formatCallsCount,
  formatCostEstimate,
  formatIsoCalendarDate,
  formatMicrosUsd,
  formatRejections,
  modelDisplayName,
  stepDisplayName
} from '../../features/settings/general/usage-format.js';

describe('usage formatting helpers', () => {
  it('formats micro-dollars to pt-BR USD with decimal comma', () => {
    expect(formatMicrosUsd(0)).toBe('US$ 0,00');
    expect(formatMicrosUsd(120_000)).toBe('US$ 0,12');
    expect(formatMicrosUsd(1_230_000)).toBe('US$ 1,23');
    expect(formatMicrosUsd(12_345_678)).toBe('US$ 12,35');
    expect(formatMicrosUsd(-500)).toBe('US$ 0,00');
  });

  it('labels costs as estimates', () => {
    expect(formatCostEstimate(1_230_000)).toBe('US$ 1,23 (estimativa)');
  });

  it('formats call counts and per-application cost line in pt-BR', () => {
    expect(formatCallsCount(0)).toBe('0 chamadas');
    expect(formatCallsCount(1)).toBe('1 chamada');
    expect(formatCallsCount(14)).toBe('14 chamadas');
    expect(formatApplicationCostLine(120_000, 14)).toBe('Custo estimado: US$ 0,12 · 14 chamadas');
  });

  it('computes the UTC calendar month date range', () => {
    expect(currentMonthRange(new Date('2026-12-19T12:00:00.000Z'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-31'
    });
    expect(currentMonthRange(new Date('2026-02-10T00:00:00.000Z'))).toEqual({
      from: '2026-02-01',
      to: '2026-02-28'
    });
  });

  it('formats ISO calendar dates and model labels', () => {
    expect(formatIsoCalendarDate('2026-12-19')).toBe('19/12/2026');
    expect(modelDisplayName('deepseek-flash')).toBe('DeepSeek Flash');
    expect(modelDisplayName('gpt-6.2-sol')).toBe('GPT-6.2 Sol');
    expect(modelDisplayName('unknown-model')).toBe('unknown-model');
    expect(stepDisplayName('proposeTailoring')).toBe('Rascunho do currículo');
    expect(stepDisplayName('unknownStep')).toBe('unknownStep');
  });

  it('formats guard rejection summaries in pt-BR', () => {
    expect(formatRejections({})).toBe('—');
    expect(formatRejections({ number: 2, evidence: 1 })).toBe('1 evidência, 2 número');
  });
});
