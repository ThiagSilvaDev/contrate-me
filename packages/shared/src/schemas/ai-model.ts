import { z } from 'zod';

/** The companies whose API runs a model. Each one has its own key. */
export const AI_PROVIDERS = ['deepseek', 'openai'] as const;
export const AI_MODELS = ['deepseek-flash', 'gpt-6.2-sol'] as const;
/** What can be chosen and stored: one model for every step, or `auto` (`AUTO_STEP_MODELS`). */
export const MODEL_OPTIONS = ['auto', ...AI_MODELS] as const;
/** Thinking levels of all models; `MODEL_INFO` lists the ones each model offers. */
export const REASONING_EFFORTS = ['off', 'low', 'medium', 'high', 'max'] as const;

export type AiProvider = (typeof AI_PROVIDERS)[number];
export type AiModel = (typeof AI_MODELS)[number];
export type ModelOption = (typeof MODEL_OPTIONS)[number];
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

/** The user's choice. With `auto`, `reasoning` is always `off` and means nothing. */
export interface ModelChoice {
  model: ModelOption;
  reasoning: ReasoningEffort;
}

/** The model and thinking level one AI step actually runs with. */
export interface StepModel {
  model: AiModel;
  reasoning: ReasoningEffort;
}

export interface ModelInfo {
  provider: AiProvider;
  label: string;
  /** Levels the app offers for this model, from least to most thinking. */
  reasoning: readonly ReasoningEffort[];
}

export const PROVIDER_LABELS: Readonly<Record<AiProvider, string>> = {
  deepseek: 'DeepSeek',
  openai: 'OpenAI'
};

export const MODEL_INFO: Readonly<Record<AiModel, ModelInfo>> = {
  'deepseek-flash': {
    provider: 'deepseek',
    label: 'DeepSeek Flash',
    reasoning: ['off', 'low', 'high', 'max']
  },
  // GPT-6.2 Sol always thinks: the API rejects turning it off.
  'gpt-6.2-sol': { provider: 'openai', label: 'GPT-6.2 Sol', reasoning: ['medium', 'high'] }
};

export const AI_STEPS = [
  'importProfile',
  'analyzeJob',
  'assessFit',
  'askEvidenceQuestions',
  'polishEvidenceAnswer',
  'improveBullets',
  'proposeTailoring',
  'chatEdit',
  'chatQuestion'
] as const;

export type AiStep = (typeof AI_STEPS)[number];

/**
 * The `auto` option: Sol only where judgment decides the result and the step runs
 * about once per application (the diagnosis and the draft it feeds), Flash for
 * the mechanical steps and for chat turns, which resend the whole context.
 */
const AUTO_STEP_MODELS: Readonly<Record<AiStep, StepModel>> = {
  importProfile: { model: 'deepseek-flash', reasoning: 'off' },
  analyzeJob: { model: 'deepseek-flash', reasoning: 'off' },
  assessFit: { model: 'gpt-6.2-sol', reasoning: 'medium' },
  askEvidenceQuestions: { model: 'deepseek-flash', reasoning: 'high' },
  polishEvidenceAnswer: { model: 'deepseek-flash', reasoning: 'low' },
  improveBullets: { model: 'deepseek-flash', reasoning: 'low' },
  proposeTailoring: { model: 'gpt-6.2-sol', reasoning: 'high' },
  chatEdit: { model: 'deepseek-flash', reasoning: 'high' },
  chatQuestion: { model: 'deepseek-flash', reasoning: 'high' }
};

/** The model a step runs with under the user's choice. */
export function stepModel(step: AiStep, { model, reasoning }: ModelChoice): StepModel {
  return model === 'auto' ? AUTO_STEP_MODELS[step] : { model, reasoning };
}

/** The providers whose keys an option needs. */
export function modelProviders(model: ModelOption): AiProvider[] {
  const models =
    model === 'auto' ? Object.values(AUTO_STEP_MODELS).map((step) => step.model) : [model];
  const used = new Set(models.map((id) => MODEL_INFO[id].provider));
  return AI_PROVIDERS.filter((provider) => used.has(provider));
}

/**
 * Replaces a thinking level the model does not offer with the next one up, or
 * with its highest. Model and level can arrive separately (a partial request, a
 * settings row), so every place that combines them goes through here.
 */
export function normalizeModelChoice({ model, reasoning }: ModelChoice): ModelChoice {
  if (model === 'auto') return { model, reasoning: 'off' };
  const offered = MODEL_INFO[model].reasoning;
  const wanted = REASONING_EFFORTS.indexOf(reasoning);
  const nearest =
    offered.find((level) => REASONING_EFFORTS.indexOf(level) >= wanted) ?? offered.at(-1);
  return { model, reasoning: nearest ?? reasoning };
}

export const DEFAULT_MODEL_CHOICE: ModelChoice = { model: 'auto', reasoning: 'off' };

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

export const AiModelSchema = z.preprocess(
  (value) => legacyModelChoice(value)?.model ?? value,
  z.enum(MODEL_OPTIONS)
);
export const AiModelIdSchema = z.enum(AI_MODELS);
export const AiStepSchema = z.enum(AI_STEPS);
export const AiProviderSchema = z.enum(AI_PROVIDERS);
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
