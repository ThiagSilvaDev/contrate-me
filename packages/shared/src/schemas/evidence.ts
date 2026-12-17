import { z } from 'zod';
import { MAX_SKILL_LENGTH } from '../domain/constants.js';
import { BulletInputSchema } from './profile.js';

/** Upper bound of evidence questions kept per generation. */
export const MAX_EVIDENCE_QUESTIONS = 8;
export const MAX_EVIDENCE_ANSWER_LENGTH = 2000;

/**
 * The AI's proposal for turning an answer into résumé material: a bullet for an
 * experience or project, a skill for a category, or nothing when the answer does
 * not prove anything (for example a plain "não"). The user always reviews it.
 */
export const EvidenceSuggestionSchema = z.object({
  kind: z.enum(['bullet', 'skill', 'none']),
  /** Bullet or skill text; empty when kind is "none". */
  text: z.string().default(''),
  /** Experience or project id that should receive the bullet. */
  recordId: z.string().optional(),
  /** Existing skill category that should receive the skill. */
  categoryId: z.string().optional(),
  /** Short pt-BR explanation shown to the user. */
  note: z.string().default(''),
  createdAt: z.string()
});

/**
 * A question the AI asks so the candidate can add evidence the Master Profile
 * lacks. It points at a diagnosis requirement and/or a profile record (experience
 * or project) and bullet. The answer is the user's own text and only enters the
 * profile through an explicit "add to profile" action.
 */
export const EvidenceQuestionSchema = z.object({
  id: z.string(),
  requirementId: z.string().optional(),
  /** Experience or project id. */
  recordId: z.string().optional(),
  bulletId: z.string().optional(),
  /** User-facing question, in pt-BR. */
  question: z.string(),
  /** Short pt-BR reason why an answer would strengthen the résumé. */
  why: z.string().default(''),
  answer: z.string().default(''),
  /** Started by the user from a requirement, not asked by the AI; new rounds keep it. */
  declared: z.boolean().optional(),
  /** The AI's polished version of the answer, reviewed by the user before saving. */
  suggestion: EvidenceSuggestionSchema.optional(),
  /** When the user added an answer to the Master Profile. */
  addedAt: z.string().optional(),
  /** What was added: a bullet of a record or a skill of a category. */
  addedAs: z
    .object({
      kind: z.enum(['bullet', 'skill']),
      targetId: z.string(),
      text: z.string()
    })
    .optional()
});

/** The latest generated questions of an application, with the user's answers. */
export const EvidenceQuestionSetSchema = z.object({
  questions: z.array(EvidenceQuestionSchema).default([]),
  generatedAt: z.string()
});

/**
 * Adds the user's (edited) answer to the Master Profile: as a new bullet of an
 * experience or project, or as a skill of an existing category.
 */
export const AddEvidenceAnswerInputSchema = z.discriminatedUnion('target', [
  z.object({
    target: z.literal('bullet'),
    recordId: z.string().min(1),
    text: BulletInputSchema.shape.content
  }),
  z.object({
    target: z.literal('skill'),
    categoryId: z.string().min(1),
    text: z
      .string()
      .trim()
      .min(1, 'Informe a habilidade')
      .max(MAX_SKILL_LENGTH, `A habilidade deve ter no máximo ${MAX_SKILL_LENGTH} caracteres.`)
  })
]);

export type EvidenceSuggestion = z.infer<typeof EvidenceSuggestionSchema>;
export type EvidenceQuestion = z.infer<typeof EvidenceQuestionSchema>;
export type EvidenceQuestionSet = z.infer<typeof EvidenceQuestionSetSchema>;
export type AddEvidenceAnswerInput = z.infer<typeof AddEvidenceAnswerInputSchema>;
