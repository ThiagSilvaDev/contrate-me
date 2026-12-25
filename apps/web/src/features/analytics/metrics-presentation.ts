import {
  FOLLOW_UP_AFTER_DAYS,
  MIN_MEDIAN_SAMPLE,
  MIN_RATE_SAMPLE,
  type MetricPeriod,
  type Rate
} from '@vitfolio/shared';
import { formatNumber, formatPercent } from '$lib/format.js';

/** "2 de 14". */
export function countText({ count, total }: Rate): string {
  return `${formatNumber(count)} de ${formatNumber(total)}`;
}

/** "29%", or null while the group is too small for a percentage. */
export function percentText({ percent }: Rate): string | null {
  return percent === null ? null : formatPercent(percent / 100);
}

/** "4 de 14 (29%)", or only the counts of a small group. */
export function rateText(rate: Rate): string {
  const percent = percentText(rate);
  return percent ? `${countText(rate)} (${percent})` : countText(rate);
}

/** How a rate moved since the period before, in percentage points. */
export function trendText(current: Rate, previous: Rate, days: number): string | null {
  if (current.percent === null || previous.percent === null) return null;
  const change = current.percent - previous.percent;
  const before = `${formatNumber(days)} dias anteriores: ${rateText(previous)}`;
  if (change === 0) return `Igual aos ${before}`;
  const points = Math.abs(change);
  return `${formatNumber(points)} ${points === 1 ? 'ponto' : 'pontos'} ${change > 0 ? 'acima' : 'abaixo'} dos ${before}`;
}

/** "cerca de 6 dias". */
export function daysText(days: number): string {
  const rounded = Math.round(days);
  if (rounded < 1) return 'menos de 1 dia';
  return `cerca de ${formatNumber(rounded)} ${rounded === 1 ? 'dia' : 'dias'}`;
}

export const PERIOD_OPTIONS: readonly { value: string; label: string; period: MetricPeriod }[] = [
  { value: '30', label: '30 dias', period: 30 },
  { value: '90', label: '90 dias', period: 90 },
  { value: 'all', label: 'Tudo', period: null }
];

/** What each number means, in the words of whoever reads it (DOMAIN §4.11). */
export const METRIC_HELP = {
  nextActions: `Primeiro as entrevistas, depois os currículos prontos sem envio, as candidaturas sem novidade há ${FOLLOW_UP_AFTER_DAYS} dias e os rascunhos parados. Os dias contam a partir da data registrada no app.`,
  sent: 'Candidaturas que você marcou como enviadas no período. As que ainda não foram enviadas não entram em nenhuma conta.',
  waiting: 'Enviadas no período, sem resposta registrada e ainda abertas.',
  replies: `Empresas que responderam, mesmo que com uma recusa. “Sem retorno” e desistência não contam. A porcentagem aparece a partir de ${MIN_RATE_SAMPLE} envios.`,
  interviews:
    'Candidaturas que chegaram à entrevista, mesmo que tenham sido recusadas depois. A comparação é com as enviadas no período.',
  offers: 'Candidaturas que chegaram à oferta, entre as que passaram por entrevista.',
  replyTime: `Mediana entre o envio e a primeira resposta registrados: metade demorou menos, metade demorou mais. Ignora respostas registradas junto com o envio e aparece a partir de ${MIN_MEDIAN_SAMPLE} respostas.`,
  sources:
    'Onde você encontrou as vagas enviadas no período. Para informar a origem, abra o status da candidatura.',
  gaps: 'Requisitos que o diagnóstico não encontrou no seu Perfil mestre, ou encontrou só em parte. A conta é sobre as vagas com requisitos avaliados.',
  matchTiers:
    'Candidaturas enviadas e com aderência calculada, separadas pela faixa de aderência atual. Mostra o que aconteceu, não o motivo.'
} as const;
