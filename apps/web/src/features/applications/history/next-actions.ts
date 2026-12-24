import type { ApplicationSummary, NextAction, NextActionKind } from '@vitfolio/shared';
import { formatNumber } from '$lib/format.js';

/** The button of each action in the overview's queue. */
export const NEXT_ACTION_LABEL: Record<NextActionKind, string> = {
  'interview-follow-up': 'Fazer follow-up',
  submit: 'Marcar como enviada',
  'follow-up': 'Fazer follow-up',
  review: 'Revisar currículo',
  generate: 'Gerar currículo'
};

/** What the application is waiting for and for how long: "Envio registrado há 9 dias". */
export function waitingText({
  kind,
  days
}: Pick<NextAction<ApplicationSummary>, 'kind' | 'days'>): string {
  const wait = `há ${formatNumber(days)} ${days === 1 ? 'dia' : 'dias'}`;
  switch (kind) {
    case 'interview-follow-up':
      return `Entrevista registrada ${wait}`;
    case 'follow-up':
      return `Envio registrado ${wait}, sem resposta`;
    case 'submit':
      return days ? `Pronta e parada ${wait}, sem envio registrado` : 'Pronta para enviar hoje';
    case 'review':
      return days ? `Rascunho parado ${wait}` : 'Rascunho atualizado hoje';
    case 'generate':
      return days ? `Vaga analisada, parada ${wait}` : 'Vaga analisada hoje';
  }
}

/** A first version of the message the user edits and sends to the company. */
export function followUpText(kind: NextActionKind, jobTitle: string): string {
  return kind === 'interview-follow-up'
    ? `Olá! Agradeço a conversa sobre a vaga de ${jobTitle}. Gostei de conhecer melhor a oportunidade e continuo com interesse. Há novidades sobre os próximos passos? Fico à disposição para o que precisarem.`
    : `Olá! Enviei minha candidatura para a vaga de ${jobTitle} e gostaria de saber se há novidades sobre o processo seletivo. Continuo com interesse na oportunidade e fico à disposição para conversar. Obrigado pela atenção!`;
}
