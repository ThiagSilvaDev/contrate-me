import type { ApplicationSummary } from '@contrate-me/shared';

function localDay(date: Date, offset = 0): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

export function recentActivity(items: readonly ApplicationSummary[], now = new Date()) {
  const currentStart = localDay(now, -6).getTime();
  const previousStart = localDay(now, -13).getTime();
  let current = 0;
  let previous = 0;

  for (const item of items) {
    const created = Date.parse(item.createdAt);
    if (created >= currentStart && created <= now.getTime()) current++;
    else if (created >= previousStart && created < currentStart) previous++;
  }
  return { current, previous };
}

export function weeklyActivity(items: readonly ApplicationSummary[], now = new Date()) {
  const monday = localDay(now, -((now.getDay() + 6) % 7));
  const created = items.map(({ createdAt }) => Date.parse(createdAt));
  const submitted = items.map(({ tracking }) => Date.parse(tracking.submittedAt ?? ''));

  return Array.from({ length: 8 }, (_, index) => {
    const start = localDay(monday, (index - 7) * 7);
    const end = localDay(start, 7);
    const inWeek = (date: number) => date >= +start && date < +end && date <= +now;
    return {
      start,
      count: created.filter(inWeek).length,
      submitted: submitted.filter(inWeek).length
    };
  });
}

export function isAwaitingResponse({ tracking }: ApplicationSummary) {
  return Boolean(tracking.submittedAt && !tracking.respondedAt && !tracking.outcome);
}

export function trackedOutcomes(items: readonly ApplicationSummary[]) {
  const submitted = items.filter(({ tracking }) => tracking.submittedAt).length;
  const interviews = items.filter(({ tracking }) => tracking.interviewAt).length;
  return {
    submitted,
    interviews,
    interviewRate: submitted ? Math.round((interviews / submitted) * 100) : null
  };
}

export function hasGeneratedResume(item: ApplicationSummary) {
  return item.status === 'generated' || Boolean(item.hasDocx || item.hasPdf);
}

/** Pipeline stages with the share kept from the previous stage. */
export function funnelStages(items: readonly ApplicationSummary[]) {
  const counts = [
    { label: 'Vagas', count: items.length },
    { label: 'Currículo gerado', count: items.filter(hasGeneratedResume).length },
    { label: 'Enviadas', count: items.filter(({ tracking }) => tracking.submittedAt).length },
    { label: 'Respostas', count: items.filter(({ tracking }) => tracking.respondedAt).length },
    { label: 'Entrevistas', count: items.filter(({ tracking }) => tracking.interviewAt).length },
    { label: 'Ofertas', count: items.filter(({ tracking }) => tracking.offerAt).length }
  ];
  return counts.map((stage, index) => {
    const previous = index > 0 ? counts[index - 1].count : null;
    return {
      ...stage,
      share: items.length ? stage.count / items.length : 0,
      conversion: previous ? Math.round((stage.count / previous) * 100) : null
    };
  });
}

export function responseOutcomes(items: readonly ApplicationSummary[]) {
  const submitted = items.filter(({ tracking }) => tracking.submittedAt).length;
  const responses = items.filter(({ tracking }) => tracking.submittedAt && tracking.respondedAt);
  return {
    submitted,
    responses: responses.length,
    awaiting: items.filter(isAwaitingResponse).length,
    responseRate: submitted ? Math.round((responses.length / submitted) * 100) : null
  };
}
