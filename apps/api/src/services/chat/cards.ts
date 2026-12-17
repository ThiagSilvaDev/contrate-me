import type {
  ChatCard,
  ChatMessage,
  EvidenceQuestion,
  FitAssessment,
  RejectedChange,
  TailoringPlan
} from '@contrate-me/shared';
import type { RewriteRejection } from '../ai/index.js';
import { rejectionText } from './copy.js';

/** The diagnosis card; the model's thinking stays out of the chat. */
export function fitCard(fit: FitAssessment): ChatCard {
  const { reasoningContent: _reasoning, ...rest } = fit;
  return { kind: 'fit', fit: rest };
}

/** The open evidence questions, without their stored answers or suggestions. */
export function questionsCard(
  questions: Pick<EvidenceQuestion, 'id' | 'question' | 'why'>[]
): ChatCard {
  return {
    kind: 'questions',
    questions: questions.map(({ id, question, why }) => ({ id, question, why }))
  };
}

/** Labels the guard's rejections with the item names the user knows. */
export function rejectedChanges(
  plan: TailoringPlan,
  rejections: RewriteRejection[]
): RejectedChange[] {
  const labels = new Map<string, string>([
    ['summary', 'Resumo'],
    ['headline', 'Título']
  ]);
  for (const record of plan.experiences) {
    const label = [record.role, record.company].filter(Boolean).join(' · ');
    record.bullets.forEach(({ id }) => labels.set(id, label));
  }
  for (const record of plan.projects) {
    record.bullets.forEach(({ id }) => labels.set(id, record.name));
  }
  const seen = new Set<string>();
  return rejections.flatMap((rejection) => {
    if (seen.has(rejection.id)) return [];
    seen.add(rejection.id);
    return [
      {
        itemId: rejection.id,
        label: labels.get(rejection.id) ?? rejection.id,
        reason: rejectionText(rejection)
      }
    ];
  });
}

/** Whether any message of the thread shows a card of this kind. */
export function hasCard(messages: ChatMessage[], kind: ChatCard['kind']): boolean {
  return messages.some(({ cards }) => cards.some((card) => card.kind === kind));
}
