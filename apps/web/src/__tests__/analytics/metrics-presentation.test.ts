import { describe, expect, it } from 'vitest';
import { rateOf } from '@vitfolio/shared';
import {
  daysText,
  percentText,
  rateText,
  trendText
} from '../../features/analytics/metrics-presentation.js';
import { followUpText, waitingText } from '../../features/applications/history/next-actions.js';

describe('metric texts', () => {
  it('always shows the counts, and the percentage only of a large enough group', () => {
    expect(rateText(rateOf(2, 9))).toBe('2 de 9');
    expect(percentText(rateOf(2, 9))).toBeNull();
    expect(rateText(rateOf(4, 14))).toBe('4 de 14 (29%)');
  });

  it('describes the change in points, and only between two percentages', () => {
    const previous = rateOf(3, 12);
    expect(trendText(rateOf(4, 14), previous, 30)).toBe(
      '4 pontos acima dos 30 dias anteriores: 3 de 12 (25%)'
    );
    expect(trendText(rateOf(12, 50), previous, 30)).toMatch(/^1 ponto abaixo dos 30 dias/);
    expect(trendText(rateOf(5, 20), previous, 90)).toMatch(/^Igual aos 90 dias anteriores/);
    expect(trendText(rateOf(4, 9), previous, 30)).toBeNull();
    expect(trendText(rateOf(4, 14), rateOf(3, 9), 30)).toBeNull();
  });

  it('rounds the median to whole days', () => {
    expect(daysText(0.2)).toBe('menos de 1 dia');
    expect(daysText(1.2)).toBe('cerca de 1 dia');
    expect(daysText(6.5)).toBe('cerca de 7 dias');
  });
});

describe('next action texts', () => {
  it('says what each application waits for and for how long', () => {
    expect(waitingText({ kind: 'interview-follow-up', days: 1 })).toBe(
      'Entrevista registrada há 1 dia'
    );
    expect(waitingText({ kind: 'follow-up', days: 9 })).toBe(
      'Envio registrado há 9 dias, sem resposta'
    );
    expect(waitingText({ kind: 'submit', days: 3 })).toBe(
      'Pronta e parada há 3 dias, sem envio registrado'
    );
    expect(waitingText({ kind: 'submit', days: 0 })).toBe('Pronta para enviar hoje');
  });

  it('writes a different message after an interview', () => {
    expect(followUpText('follow-up', 'Dev')).toContain('Enviei minha candidatura');
    expect(followUpText('interview-follow-up', 'Dev')).toContain('conversa sobre a vaga de Dev');
  });
});
