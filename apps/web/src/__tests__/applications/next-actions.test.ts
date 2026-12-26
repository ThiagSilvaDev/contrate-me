import { describe, expect, it } from 'vitest';
import { EMPTY_TRACKING, nextActions, type ApplicationTracking } from '@vitfolio/shared';
import {
  followUpText,
  trackingDetail,
  trackingNote,
  waitingText,
  type TrackedApplication
} from '../../features/applications/tracking/next-actions.js';
import {
  fromDateTimeField,
  toDateTimeField
} from '../../features/applications/tracking/tracking-dates.js';
import {
  newsOptions,
  registeredText,
  silenceOptions
} from '../../features/applications/tracking/tracking-news.js';

const now = new Date(2026, 11, 25, 10);
/** Days from now, at a local hour, as the dates are shown. */
const at = (days: number, hour = 9) => new Date(2026, 11, 25 + days, hour).toISOString();

function application(
  tracking: Partial<ApplicationTracking> = {},
  updatedAt = at(0)
): TrackedApplication {
  return {
    id: 'app',
    jobTitle: 'Dev',
    companyName: 'Loja',
    jobUrl: null,
    status: 'generated',
    tracking: { ...EMPTY_TRACKING, ...tracking },
    updatedAt
  };
}

function waiting(tracking: Partial<ApplicationTracking>, updatedAt?: string): string | null {
  const [action] = nextActions([application(tracking, updatedAt)], now);
  return action ? waitingText(action, now) : null;
}

const sent = { submittedAt: at(-20) };
const replied = { ...sent, respondedAt: at(-7) };
const interviewed = { ...replied, interviewAt: at(-4) };

describe('what each application waits for', () => {
  it('says for how long, or when the interview is', () => {
    expect(waiting({}, at(-3))).toBe('Pronta e parada há 3 dias, sem envio registrado');
    expect(waiting({})).toBe('Pronta para enviar hoje');
    expect(waiting({ submittedAt: at(-9) })).toBe('Envio registrado há 9 dias, sem resposta');
    expect(waiting({ ...sent, followedUpAt: at(-8) })).toBe(
      'Retorno pedido há 8 dias, sem novidade'
    );
    expect(waiting(replied)).toBe('Resposta registrada há 7 dias, sem novidade');
    expect(waiting(interviewed)).toBe('Entrevista registrada há 4 dias, sem data');
    expect(waiting({ ...interviewed, interviewDate: at(0, 14) })).toBe('Entrevista hoje, às 14:00');
    expect(waiting({ ...interviewed, interviewDate: at(14, 14) })).toBe(
      'Entrevista em 8 de janeiro, às 14:00'
    );
    expect(waiting({ ...interviewed, interviewDate: at(-1) })).toBe(
      'Entrevista ontem, sem novidade registrada'
    );
    expect(waiting({ ...interviewed, offerAt: at(-7) })).toBe(
      'Oferta registrada há 7 dias, sem decisão'
    );
  });

  it('tells the page of a sent application when it comes back, while nothing is due', () => {
    expect(trackingNote(application({ submittedAt: at(0) }), now)).toBe(
      'Se não houver novidade até 1 de janeiro, lembramos você no Início.'
    );
    expect(trackingNote(application({ submittedAt: at(-9) }), now)).toBe(
      'Envio registrado há 9 dias, sem resposta.'
    );
    const over = { ...sent, outcome: 'rejected' as const, outcomeAt: at(-1) };
    expect(trackingNote(application(over), now)).toBeNull();
  });

  it('adds to the status what it does not say', () => {
    const detail = (tracking: Partial<ApplicationTracking>) =>
      trackingDetail(application(tracking), now);
    expect(detail(sent)).toBeNull();
    expect(detail({ ...sent, followedUpAt: at(-1) })).toMatch(/^Retorno pedido em 24/);
    expect(detail({ ...interviewed, interviewDate: at(1, 14) })).toBe('amanhã, às 14:00');
  });

  it('writes to the company about the step the application is in', () => {
    expect(followUpText(application(sent))).toContain(
      'Enviei minha candidatura para a vaga de Dev'
    );
    expect(followUpText(application(replied))).toContain('Agradeço o retorno');
    expect(followUpText(application(interviewed))).toContain('Agradeço a conversa');
  });
});

describe('registering news', () => {
  const labels = (tracking: Partial<ApplicationTracking>, due = true) => {
    const item = application(tracking);
    return [newsOptions(item), silenceOptions(item, due)].map((options) =>
      options.map(({ label }) => label)
    );
  };

  it('offers what can happen next and what to do while nothing does', () => {
    expect(labels(sent)).toEqual([
      ['A empresa respondeu', 'Marcaram uma entrevista', 'Recebi uma recusa'],
      ['Pedir retorno', 'Lembrar em 7 dias', 'Encerrar sem retorno']
    ]);
    // Nothing is due, so there is nothing to put off.
    expect(labels(sent, false)[1]).toEqual(['Pedir retorno', 'Encerrar sem retorno']);
    expect(labels(interviewed)[0]).toContain('Já sei a data');
    expect(labels({ ...interviewed, offerAt: at(-7) })).toEqual([
      ['Aceitei a oferta', 'Recusei a oferta'],
      ['Lembrar em 7 dias']
    ]);
  });

  it('confirms what was registered and says what comes next', () => {
    expect(
      registeredText(application({ submittedAt: at(0) }), { status: 'submitted' }, now)
    ).toEqual({
      title: 'Candidatura marcada como enviada.',
      next: 'Se não houver novidade até 1 de janeiro, lembramos você no Início.'
    });
    expect(
      registeredText(
        application({ ...interviewed, interviewDate: at(1, 14) }),
        { status: 'interview' },
        now
      ).title
    ).toBe('Entrevista marcada para amanhã, às 14:00.');
    expect(
      registeredText(application({ ...sent, remindAt: at(7, 0) }), { remindAt: at(7, 0) }, now)
    ).toEqual({ title: 'Lembramos você em 1 de janeiro.' });
    expect(registeredText(application(), { status: 'untracked' }, now)).toEqual({
      title: 'Candidatura de volta à preparação.',
      next: undefined
    });
  });

  it('keeps the interview in the time zone of the person', () => {
    expect(toDateTimeField(at(1, 14))).toBe('2026-12-26T14:00');
    expect(fromDateTimeField('2026-12-26T14:00')).toBe(at(1, 14));
    expect(toDateTimeField(null)).toBe('');
    expect(fromDateTimeField('')).toBeNull();
  });
});
