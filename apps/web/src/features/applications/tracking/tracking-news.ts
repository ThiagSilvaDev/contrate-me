import {
  applicationStage,
  type ApplicationStage,
  type ApplicationTrackingInput
} from '@vitfolio/shared';
import {
  interviewDateText,
  reminderDayText,
  reminderText,
  type TrackedApplication
} from './next-actions.js';
import { reminderAfter } from './tracking-dates.js';

/** How long "Lembrar em 7 dias" waits. */
const REMINDER_DAYS = 7;

/** What the tracking dialog shows: what happened, the message to the company, or the date. */
export type TrackingView = 'news' | 'follow-up' | 'interview';

/** An answer to "Alguma novidade?": what it registers, or the view it needs first. */
export interface NewsOption {
  label: string;
  input?: ApplicationTrackingInput;
  view?: TrackingView;
}

const REPLIED: NewsOption = { label: 'A empresa respondeu', input: { status: 'responded' } };
const INTERVIEW: NewsOption = { label: 'Marcaram uma entrevista', view: 'interview' };
const OFFER: NewsOption = { label: 'Recebi uma oferta', input: { status: 'offer' } };
const REJECTED: NewsOption = { label: 'Recebi uma recusa', input: { status: 'rejected' } };

/** What may have happened at each step, the most likely good news first. */
export function newsOptions(item: Pick<TrackedApplication, 'status' | 'tracking'>): NewsOption[] {
  switch (applicationStage(item)) {
    case 'submitted':
      return [REPLIED, INTERVIEW, REJECTED];
    case 'responded':
      return [INTERVIEW, OFFER, REJECTED];
    case 'interview':
      return [
        OFFER,
        {
          label: item.tracking.interviewDate ? 'Tenho outra entrevista' : 'Já sei a data',
          view: 'interview'
        },
        REJECTED
      ];
    case 'offer':
      return [
        { label: 'Aceitei a oferta', input: { status: 'accepted' } },
        { label: 'Recusei a oferta', input: { status: 'withdrawn' } }
      ];
    default:
      return [];
  }
}

/**
 * What can be done while nothing happened. A reminder is only offered for an application that
 * is already among the next actions, and nobody asks for news about an offer they have.
 */
export function silenceOptions(
  item: Pick<TrackedApplication, 'status' | 'tracking'>,
  due: boolean
): NewsOption[] {
  const stage = applicationStage(item);
  const ask: NewsOption = {
    label: stage === 'interview' ? 'Agradecer e pedir retorno' : 'Pedir retorno',
    view: 'follow-up'
  };
  const later: NewsOption = {
    label: `Lembrar em ${REMINDER_DAYS} dias`,
    input: { remindAt: reminderAfter(REMINDER_DAYS) }
  };
  const close: NewsOption = {
    label: 'Encerrar sem retorno',
    input: { status: 'no_response' }
  };
  return [
    ...(stage === 'offer' ? [] : [ask]),
    ...(due ? [later] : []),
    ...(stage === 'offer' ? [] : [close])
  ];
}

const REGISTERED: Partial<Record<ApplicationStage, string>> = {
  submitted: 'Candidatura marcada como enviada.',
  responded: 'Resposta registrada.',
  offer: 'Oferta registrada. Parabéns!',
  accepted: 'Oferta aceita. Parabéns pela conquista!',
  rejected: 'Recusa registrada.',
  no_response: 'Candidatura encerrada sem retorno.',
  withdrawn: 'Candidatura encerrada.'
};

/** What a change left registered and what comes next, for the message that confirms it. */
export function registeredText(
  item: Pick<TrackedApplication, 'status' | 'tracking'>,
  input: ApplicationTrackingInput,
  now = new Date()
): { title: string; next?: string } {
  const next = reminderText(item, now) ?? undefined;
  if ('remindAt' in input) {
    const day = reminderDayText(item, now);
    return { title: day ? `Lembramos você em ${day}.` : 'Lembrete salvo.' };
  }
  if ('followedUp' in input) return { title: 'Pedido de retorno registrado.', next };

  const stage = applicationStage(item);
  const { interviewDate } = item.tracking;
  if (stage === 'interview') {
    return interviewDate
      ? {
          title: `Entrevista marcada para ${interviewDateText(interviewDate, now, '')}.`,
          next: 'Use “Preparar entrevista” para ver o que podem perguntar.'
        }
      : { title: 'Entrevista registrada.', next: 'Quando souber a data, atualize a situação.' };
  }
  return { title: REGISTERED[stage] ?? 'Candidatura de volta à preparação.', next };
}
