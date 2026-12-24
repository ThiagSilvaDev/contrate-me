import { z } from 'zod';
import {
  MAX_WRITING_ANSWERS,
  MAX_WRITING_ANSWER_LENGTH,
  MAX_WRITING_BULLETS,
  MAX_WRITING_NOTES_LENGTH,
  MAX_WRITING_QUESTIONS,
  MAX_WRITING_QUESTION_LENGTH
} from '../domain/constants.js';
import { BulletInputSchema } from './profile.js';

/**
 * Contracts of the writing helper in the experience and project editors. It works on the
 * draft in the editor, which may not be saved yet, so nothing here refers to stored ids.
 */

const field = (max: number) => z.string().trim().max(max).default('');

/** A bullet of the draft, under a key the client picks to find it again in the answer. */
export const WritingBulletSchema = z.object({
  key: z.string().trim().min(1).max(40),
  content: BulletInputSchema.shape.content
});

const draftFields = {
  startDate: field(40),
  endDate: field(40),
  isCurrent: z.boolean().default(false),
  bullets: z
    .array(WritingBulletSchema)
    .max(MAX_WRITING_BULLETS)
    .default([])
    .refine((bullets) => new Set(bullets.map(({ key }) => key)).size === bullets.length, {
      message: 'Cada tópico precisa de uma chave própria.'
    })
};

/** What the editor shows. Links and location stay out: the model does not need them. */
export const WritingRecordSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('experience'),
    role: field(160),
    company: field(160),
    subtitle: field(160),
    ...draftFields
  }),
  z.object({
    kind: z.literal('project'),
    name: field(160),
    roleOrContext: field(160),
    techStack: z.array(z.string().trim().min(1).max(160)).max(60).default([]),
    ...draftFields
  })
]);

/** An answer to a question of an earlier round: a fact the person states. */
export const WritingAnswerSchema = z.object({
  question: z.string().trim().min(1).max(MAX_WRITING_QUESTION_LENGTH),
  answer: z.string().trim().min(1).max(MAX_WRITING_ANSWER_LENGTH)
});

export const NOTHING_TO_IMPROVE_MESSAGE =
  'Conte em poucas palavras o que você fez. Uma frase simples já ajuda.';

/** `POST /api/profile/bullet-suggestions`. */
export const ImproveBulletsInputSchema = z
  .object({
    record: WritingRecordSchema,
    /** What the person did, in their own words. */
    notes: field(MAX_WRITING_NOTES_LENGTH),
    answers: z.array(WritingAnswerSchema).max(MAX_WRITING_ANSWERS).default([])
  })
  .refine(
    ({ record, notes, answers }) => record.bullets.length > 0 || notes || answers.length > 0,
    { message: NOTHING_TO_IMPROVE_MESSAGE, path: ['notes'] }
  );

export const BulletSuggestionSchema = z.object({
  /** The bullet it rewrites; absent for a new one. */
  bulletKey: z.string().optional(),
  text: z.string().min(1),
  /** Short pt-BR explanation shown to the person. */
  reason: z.string()
});

/** A neutral, optional question about a fact that would make a bullet stronger, in pt-BR. */
export const WritingQuestionSchema = z.object({
  question: z.string().min(1),
  why: z.string()
});

/** What the helper answers. The person reviews it, and nothing of it is stored. */
export const BulletSuggestionsSchema = z.object({
  suggestions: z.array(BulletSuggestionSchema),
  questions: z.array(WritingQuestionSchema).max(MAX_WRITING_QUESTIONS)
});

export type WritingRecord = z.infer<typeof WritingRecordSchema>;
export type WritingAnswer = z.infer<typeof WritingAnswerSchema>;
export type ImproveBulletsInput = z.infer<typeof ImproveBulletsInputSchema>;
export type BulletSuggestion = z.infer<typeof BulletSuggestionSchema>;
export type WritingQuestion = z.infer<typeof WritingQuestionSchema>;
export type BulletSuggestions = z.infer<typeof BulletSuggestionsSchema>;
