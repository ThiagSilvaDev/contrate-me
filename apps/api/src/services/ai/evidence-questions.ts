import { z } from 'zod';
import {
  MAX_BULLET_CONTENT_LENGTH,
  MAX_EVIDENCE_QUESTIONS,
  MAX_SKILL_LENGTH,
  normalizeLookupKey,
  type EvidenceQuestion,
  type EvidenceSuggestion,
  type FitRequirement,
  type FullProfile
} from '@contrate-me/shared';
import { extractNumericTokens, type ProjectedProfile } from './evidence-guard.js';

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

/** What the model returns when polishing an answer; ids are checked in code. */
export const evidenceSuggestionSchema = z.object({
  kind: z.enum(['bullet', 'skill', 'none']),
  text: z
    .string()
    .nullish()
    .transform((value) => value?.trim() ?? ''),
  recordId: optionalId,
  categoryId: optionalId,
  note: z
    .string()
    .nullish()
    .transform((value) => value?.trim() ?? '')
});

export type RawEvidenceSuggestion = z.infer<typeof evidenceSuggestionSchema>;

/** Numbers of the polished text that neither the answer nor the target record states. */
export function unsupportedSuggestionNumbers(text: string, sources: string[]): string[] {
  const known = new Set(sources.flatMap(extractNumericTokens));
  return [...new Set(extractNumericTokens(text))].filter((token) => !known.has(token));
}

const NO_EVIDENCE_NOTE =
  'A resposta não traz um fato que possa virar tópico ou habilidade. Você pode complementá-la e enviar de novo.';

/**
 * Turns the model output into a suggestion the UI can offer: unknown ids fall
 * back to the question's record (or none, so the user picks), texts are capped,
 * and an empty text becomes "none".
 */
export function validateEvidenceSuggestion(
  raw: RawEvidenceSuggestion,
  question: EvidenceQuestion,
  profile: FullProfile,
  now: string
): EvidenceSuggestion {
  const records = [...profile.experiences, ...profile.projects];
  const none = (note: string): EvidenceSuggestion => ({
    kind: 'none',
    text: '',
    note: note || NO_EVIDENCE_NOTE,
    createdAt: now
  });
  const text = raw.text.trim();
  if (raw.kind === 'none' || !text) return none(raw.kind === 'none' ? raw.note : '');

  if (raw.kind === 'bullet') {
    const recordId =
      records.find(({ id }) => id === raw.recordId)?.id ??
      records.find(({ id }) => id === question.recordId)?.id;
    return {
      kind: 'bullet',
      text: text.slice(0, MAX_BULLET_CONTENT_LENGTH),
      ...(recordId ? { recordId } : {}),
      note: raw.note,
      createdAt: now
    };
  }

  const categoryId = profile.skillCategories.find(({ id }) => id === raw.categoryId)?.id;
  return {
    kind: 'skill',
    text: text.slice(0, MAX_SKILL_LENGTH),
    ...(categoryId ? { categoryId } : {}),
    note: raw.note,
    createdAt: now
  };
}
