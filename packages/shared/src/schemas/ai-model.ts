import { z } from 'zod';

/**
 * DeepSeek model IDs. The app runs every AI step on Flash; only the thinking
 * level changes. The list stays an enum so stored rows keep recording the model.
 */
export const DEEPSEEK_MODELS = ['deepseek-flash'] as const;
/** Thinking mode: `off` disables it, the others map to DeepSeek's `reasoning_effort`. */
export const REASONING_EFFORTS = ['off', 'low', 'high', 'max'] as const;

export type DeepSeekModel = (typeof DEEPSEEK_MODELS)[number];
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

/** The model and thinking level one AI step runs with. */
export interface ModelChoice {
  model: DeepSeekModel;
  reasoning: ReasoningEffort;
}

export const DEFAULT_MODEL_CHOICE: ModelChoice = { model: 'deepseek-flash', reasoning: 'off' };

/**
 * Model IDs no longer offered, still found in stored data and old clients:
 * DeepSeek discontinued deepseek-chat and deepseek-reasoner on 2026-07-24, and
 * the app dropped deepseek-v4-pro in favor of Flash with a higher thinking level.
 */
const LEGACY_MODEL_CHOICES: ReadonlyMap<string, ModelChoice> = new Map<string, ModelChoice>([
  ['deepseek-chat', { model: 'deepseek-flash', reasoning: 'off' }],
  ['deepseek-reasoner', { model: 'deepseek-flash', reasoning: 'high' }],
  ['deepseek-v4-pro', { model: 'deepseek-flash', reasoning: 'high' }]
]);

/** The current equivalent of a discontinued model ID, or undefined for any other value. */
export function legacyModelChoice(value: unknown): ModelChoice | undefined {
  return typeof value === 'string' ? LEGACY_MODEL_CHOICES.get(value) : undefined;
}

export const DeepSeekModelSchema = z.preprocess(
  (value) => legacyModelChoice(value)?.model ?? value,
  z.enum(DEEPSEEK_MODELS)
);
export const ReasoningEffortSchema = z.enum(REASONING_EFFORTS);

/**
 * Preprocessor for request bodies with `model` and `reasoning`: a discontinued
 * model ID also implies its thinking level when the request names none.
 */
export function withLegacyReasoning(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  const input = value as { model?: unknown; reasoning?: unknown };
  const legacy = legacyModelChoice(input.model);
  return legacy && input.reasoning === undefined
    ? { ...input, reasoning: legacy.reasoning }
    : value;
}
