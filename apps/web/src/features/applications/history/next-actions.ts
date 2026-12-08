import type { ApplicationSummary } from '@contrate-me/shared';
import { isAwaitingResponse, trackedOutcomes } from '../../analytics/application-activity.js';

const FOLLOW_UP_DELAY = 7 * 24 * 60 * 60 * 1000;

export function nextActions(items: readonly ApplicationSummary[], now = new Date()) {
  const reviewing: ApplicationSummary[] = [];
  const analyzed: ApplicationSummary[] = [];
  const unsent: ApplicationSummary[] = [];
  const followUps: ApplicationSummary[] = [];

  for (const item of items) {
    if (item.status === 'reviewing') reviewing.push(item);
    else if (item.status === 'analyzed') analyzed.push(item);
    else if (item.status === 'generated' && !item.tracking.submittedAt) unsent.push(item);
    else if (
      isAwaitingResponse(item) &&
      +now - Date.parse(item.tracking.submittedAt ?? '') > FOLLOW_UP_DELAY
    ) {
      followUps.push(item);
    }
  }

  return [
    { action: 'review', label: 'Revisar currículo', items: reviewing },
    { action: 'generate', label: 'Gerar currículo', items: analyzed },
    { action: 'submit', label: 'Marcar como enviada', items: unsent },
    { action: 'follow-up', label: 'Fazer follow-up', items: followUps }
  ] as const;
}

export function monthlyOutcomes(items: readonly ApplicationSummary[], now = new Date()) {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  return trackedOutcomes(
    items.filter(({ tracking }) => {
      const submitted = Date.parse(tracking.submittedAt ?? '');
      return submitted >= +monthStart && submitted <= +now;
    })
  );
}
