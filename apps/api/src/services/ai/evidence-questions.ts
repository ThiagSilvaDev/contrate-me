import { z } from 'zod';
import {
  MAX_EVIDENCE_QUESTIONS,
  normalizeLookupKey,
  type EvidenceQuestion,
  type FitRequirement
} from '@contrate-me/shared';
import type { ProjectedProfile } from './evidence-guard.js';

const optionalId = z
  .string()
  .nullish()
  .transform((value) => value?.trim() || undefined);

/** What the model returns; ids are checked against the profile and the diagnosis in code. */
export const evidenceQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        requirementId: optionalId,
        recordId: optionalId,
        bulletId: optionalId,
        question: z.string(),
        why: z.string().default('')
      })
    )
    .default([])
});

export type RawEvidenceQuestion = z.infer<typeof evidenceQuestionsSchema>['questions'][number];

/** Lower ranks come first: must-have gaps, then highlighted requirements, then the rest. */
function rank(requirement: FitRequirement | undefined): number {
  if (!requirement) return 3;
  if (requirement.priority === 'required' && requirement.status !== 'supported') return 0;
  if (requirement.focus === 'highlight') return 1;
  return 2;
}

/**
 * Keeps only questions whose ids exist: the requirement in the diagnosis, the
 * record among experiences and projects, the bullet inside that record (its
 * record is filled in when only the bullet is given). A question must point at
 * something, may not target an ignored requirement nor a proven one unless it
 * asks about a specific bullet. Duplicates are dropped, the list is ordered by
 * priority and capped.
 */
export function validateEvidenceQuestions(
  raw: RawEvidenceQuestion[],
  profile: ProjectedProfile,
  requirements: FitRequirement[]
): EvidenceQuestion[] {
  const requirementById = new Map(requirements.map((item) => [item.id, item]));
  const records = [...profile.experiences, ...profile.projects];
  const recordIds = new Set(records.map(({ id }) => id));
  const bulletOwner = new Map(
    records.flatMap(({ id, bullets }) => bullets.map((bullet) => [bullet.id, id] as const))
  );
  const seen = new Set<string>();
  const kept: Array<Omit<EvidenceQuestion, 'id'> & { rank: number }> = [];

  for (const item of raw) {
    const question = item.question.trim();
    const key = normalizeLookupKey(question);
    if (!question || seen.has(key)) continue;
    const { requirementId, bulletId } = item;
    const requirement = requirementId ? requirementById.get(requirementId) : undefined;
    if (requirementId && !requirement) continue;
    const owner = bulletId ? bulletOwner.get(bulletId) : undefined;
    if (bulletId && !owner) continue;
    const recordId = item.recordId ?? owner;
    if (recordId && !recordIds.has(recordId)) continue;
    if (owner && owner !== recordId) continue;
    if (!requirementId && !recordId) continue;
    if (requirement?.focus === 'ignore') continue;
    if (requirement?.status === 'supported' && !bulletId) continue;

    seen.add(key);
    kept.push({
      ...(requirementId ? { requirementId } : {}),
      ...(recordId ? { recordId } : {}),
      ...(bulletId ? { bulletId } : {}),
      question,
      why: item.why.trim(),
      answer: '',
      rank: rank(requirement)
    });
  }

  return kept
    .map((item, index) => ({ item, index }))
    .sort((a, b) => a.item.rank - b.item.rank || a.index - b.index)
    .slice(0, MAX_EVIDENCE_QUESTIONS)
    .map(({ item: { rank: _rank, ...question } }, index) => ({
      id: `question-${index + 1}`,
      ...question
    }));
}
