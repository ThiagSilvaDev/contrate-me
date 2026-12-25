import {
  applicationPhase,
  applicationStage,
  nextActions,
  trackingReminder,
  type ApplicationSummary,
  type NextAction,
  type NextActionKind
} from '@vitfolio/shared';
import {
  formatDayLongMonth,
  formatDayMonth,
  formatNumber,
  formatRelative,
  formatTime
} from '$lib/format.js';

/** What the texts about a sent application, and the dialog that changes it, need to know. */
export type TrackedApplication = Pick<
  ApplicationSummary,
  'id' | 'jobTitle' | 'companyName' | 'jobUrl' | 'status' | 'tracking' | 'updatedAt'
>;

/** The button of each next action, the same in the overview, the lists and the chat. */
export const NEXT_ACTION_LABEL: Record<NextActionKind, string> = {
  interview: 'Preparar entrevista',
  'interview-follow-up': 'Atualizar situação',
  submit: 'Marcar como enviada',
  'follow-up': 'Pedir retorno',
  'check-in': 'Atualizar situação',
  review: 'Revisar rascunho',
  generate: 'Continuar'
};

/** "hoje, às 14:00", "amanhã, às 14:00" or "em 8 de janeiro, às 14:00", with another word for "em". */
export function interviewDateText(iso: string, now: Date, on = 'em '): string {
  const date = new Date(iso);
  const daysAhead = [0, 1].find((days) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
    return day.toDateString() === date.toDateString();
  });
  const day =
    daysAhead === undefined ? `${on}${formatDayLongMonth(date)}` : formatRelative(daysAhead, 'day');
  return `${day}, às ${formatTime(date)}`;
}

/** What the application is waiting for and for how long: "Envio registrado há 9 dias". */
export function waitingText(
  { kind, at, days, item }: NextAction<Pick<ApplicationSummary, 'status' | 'tracking'>>,
  now = new Date()
): string {
  const ago = formatRelative(-days, 'day');
  const still = `há ${formatNumber(days)} ${days === 1 ? 'dia' : 'dias'}`;
  switch (kind) {
    case 'interview':
      return `Entrevista ${interviewDateText(at, now)}`;
    case 'interview-follow-up':
      return item.tracking.interviewDate
        ? `Entrevista ${ago}, sem novidade registrada`
        : `Entrevista registrada ${ago}, sem data`;
    case 'follow-up':
      return `Envio registrado ${ago}, sem resposta`;
    case 'check-in':
      if (at === item.tracking.followedUpAt) return `Retorno pedido ${ago}, sem novidade`;
      return applicationStage(item) === 'offer'
        ? `Oferta registrada ${ago}, sem decisão`
        : `Resposta registrada ${ago}, sem novidade`;
    case 'submit':
      return days ? `Pronta e parada ${still}, sem envio registrado` : 'Pronta para enviar hoje';
    case 'review':
      return days ? `Rascunho parado ${still}` : 'Rascunho atualizado hoje';
    case 'generate':
      return days ? `Vaga analisada, parada ${still}` : 'Vaga analisada hoje';
  }
}

/**
 * What the status of a sent application does not say: when the interview is, or that the user
 * already asked for news since the last step.
 */
export function trackingDetail(
  item: Pick<ApplicationSummary, 'status' | 'tracking'>,
  now: Date
): string | null {
  const reminder = trackingReminder(item, now);
  if (reminder?.kind === 'interview') return interviewDateText(reminder.at, now);
  const { followedUpAt } = item.tracking;
  return reminder && followedUpAt && reminder.at === followedUpAt
    ? `Retorno pedido em ${formatDayMonth(followedUpAt)}`
    : null;
}

/** "1 de janeiro": from when a sent application is back among the next actions, if it is not yet. */
export function reminderDayText(
  item: Pick<ApplicationSummary, 'status' | 'tracking'>,
  now: Date
): string | null {
  const reminder = trackingReminder(item, now);
  return reminder && reminder.from > now ? formatDayLongMonth(reminder.from) : null;
}

/** When the app brings a sent application back to the user, if it did not yet. */
export function reminderText(
  item: Pick<ApplicationSummary, 'status' | 'tracking'>,
  now: Date
): string | null {
  const day = reminderDayText(item, now);
  return day && `Se não houver novidade até ${day}, lembramos você no Início.`;
}

/** What a sent application waits for, for its own page: what is due, or when it will be. */
export function trackingNote(item: TrackedApplication, now: Date): string | null {
  if (applicationPhase(item) !== 'tracking') return null;
  const due = nextActions([item], now)[0];
  return due ? `${waitingText(due, now)}.` : reminderText(item, now);
}

/** A first version of the message the user edits and sends to the company. */
export function followUpText({ jobTitle, ...item }: TrackedApplication): string {
  switch (applicationStage(item)) {
    case 'interview':
      return `Olá! Agradeço a conversa sobre a vaga de ${jobTitle}. Gostei de conhecer melhor a oportunidade e continuo com interesse. Há novidades sobre os próximos passos? Fico à disposição para o que precisarem.`;
    case 'responded':
      return `Olá! Agradeço o retorno sobre a vaga de ${jobTitle}. Continuo com interesse na oportunidade. Há novidades sobre os próximos passos? Fico à disposição para o que precisarem.`;
    default:
      return `Olá! Enviei minha candidatura para a vaga de ${jobTitle} e gostaria de saber se há novidades sobre o processo seletivo. Continuo com interesse na oportunidade e fico à disposição para conversar. Agradeço a atenção!`;
  }
}
