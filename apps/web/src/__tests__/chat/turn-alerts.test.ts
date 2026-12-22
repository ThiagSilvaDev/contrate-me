import { describe, expect, it } from 'vitest';
import {
  BUDGET_EXCEEDED_ALERT_MESSAGE,
  BUDGET_EXCEEDED_CODE,
  describeTurnAlert
} from '../../features/chat/state/turn-alerts.js';

describe('describeTurnAlert', () => {
  it('maps BUDGET_EXCEEDED to a non-retryable alert with a link to the usage page', () => {
    expect(
      describeTurnAlert({
        message: 'O orçamento mensal de IA foi atingido.',
        code: BUDGET_EXCEEDED_CODE,
        retryable: true
      })
    ).toEqual({
      message: 'O orçamento mensal de IA foi atingido.',
      retryable: false,
      settingsLink: { href: '/settings/usage', label: 'Ver uso de IA' }
    });

    expect(describeTurnAlert({ message: '', code: BUDGET_EXCEEDED_CODE })).toEqual({
      message: BUDGET_EXCEEDED_ALERT_MESSAGE,
      retryable: false,
      settingsLink: { href: '/settings/usage', label: 'Ver uso de IA' }
    });
  });

  it('keeps other errors retryable by default with no settings link', () => {
    expect(describeTurnAlert({ message: 'Falha temporária.' })).toEqual({
      message: 'Falha temporária.',
      retryable: true
    });
    expect(describeTurnAlert({ message: 'Chave inválida.', retryable: false })).toEqual({
      message: 'Chave inválida.',
      retryable: false
    });
  });
});
