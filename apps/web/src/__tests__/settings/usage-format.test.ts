import { describe, expect, it } from 'vitest';
import {
  budgetProgress,
  currentMonthRange,
  formatApplicationCostLine,
  formatBudgetInput,
  formatCallsCount,
  formatCostEstimate,
  formatIsoCalendarDate,
  formatMicrosUsd,
  formatRejections,
  modelDisplayName,
  parseBudgetInput,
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

  it('parses and formats monthly budget inputs in pt-BR', () => {
    expect(parseBudgetInput('')).toEqual({ ok: true, value: null });
    expect(parseBudgetInput('   ')).toEqual({ ok: true, value: null });
    expect(parseBudgetInput('5,50')).toEqual({ ok: true, value: 5.5 });
    expect(parseBudgetInput('10.25')).toEqual({ ok: true, value: 10.25 });
    expect(parseBudgetInput('0').ok).toBe(false);
    expect(parseBudgetInput('-2').ok).toBe(false);
    expect(parseBudgetInput('abc').ok).toBe(false);

    expect(formatBudgetInput(null)).toBe('');
    expect(formatBudgetInput(5.5)).toBe('5,50');
  });

  it('classifies budget progress thresholds at 80% warning and 100% exceeded', () => {
    expect(budgetProgress(500_000, null)).toEqual({ ratio: 0, percent: 0, level: 'none' });
    expect(budgetProgress(500_000, 1)).toEqual({ ratio: 0.5, percent: 50, level: 'ok' });
    expect(budgetProgress(800_000, 1)).toEqual({ ratio: 0.8, percent: 80, level: 'warning' });
    expect(budgetProgress(1_200_000, 1)).toEqual({ ratio: 1.2, percent: 100, level: 'exceeded' });
  });
});
