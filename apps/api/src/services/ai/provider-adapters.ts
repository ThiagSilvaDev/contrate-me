import type OpenAI from 'openai';
import {
  MODEL_INFO,
  PROVIDER_LABELS,
  type AiProvider,
  type ReasoningEffort,
  type StepModel
} from '@contrate-me/shared';

type Messages = OpenAI.Chat.Completions.ChatCompletionMessageParam[];

/** The request the SDK sends; provider extensions are typed inside each adapter. */
export type CompletionRequest = OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming;

/** What a completion answered, read the way its provider reports it. */
export interface ModelAnswer {
  content: string;
  /** The provider's visible thinking, when it returns one. */
  reasoning?: string;
  /** The answer hit the output cap. */
  truncated: boolean;
}

/**
 * Everything that differs between providers behind the OpenAI-compatible API: request
 * parameters, how the answer is read, and how the provider is named to the user.
 */
export interface ProviderAdapter {
  provider: AiProvider;
  /** Shown to the user, e.g. in a missing key message. */
  label: string;
  /** The environment variable that holds the API key. */
  apiKeyEnv: string;
  /** Whether the step thinks before it answers, which takes longer. */
  thinks(model: StepModel): boolean;
  /** One JSON-mode request. `doubleBudget` retries an answer the output cap cut short. */
  buildRequest(model: StepModel, messages: Messages, doubleBudget: boolean): CompletionRequest;
  readAnswer(completion: OpenAI.Chat.Completions.ChatCompletion): ModelAnswer;
}

/** Output budget: thinking spends tokens before the answer. Doubled to retry a truncated answer. */
const DEEPSEEK_MAX_TOKENS = { thinking: 16384, direct: 8192 } as const;
/** OpenAI counts thinking against this cap and suggests reserving at least 25k for it. */
const OPENAI_MAX_TOKENS = 32768;

/**
 * DeepSeek's thinking mode is a request parameter, and `max` is an effort the SDK types
 * do not know. Thinking ignores sampling settings, so temperature is only sent with
 * thinking off.
 */
type DeepSeekRequest = Omit<CompletionRequest, 'reasoning_effort'> & {
  thinking: { type: 'enabled' | 'disabled' };
  reasoning_effort?: Exclude<ReasoningEffort, 'off'>;
};

/** DeepSeek returns its thinking in a field the SDK types do not know. */
type DeepSeekMessage = OpenAI.Chat.Completions.ChatCompletionMessage & {
  reasoning_content?: string;
};

const deepseekAdapter: ProviderAdapter = {
  provider: 'deepseek',
  label: PROVIDER_LABELS.deepseek,
  apiKeyEnv: 'DEEPSEEK_API_KEY',
  thinks: ({ reasoning }) => reasoning !== 'off',
  buildRequest({ model, reasoning }, messages, doubleBudget) {
    const thinking = reasoning !== 'off';
    const budget = thinking ? DEEPSEEK_MAX_TOKENS.thinking : DEEPSEEK_MAX_TOKENS.direct;
    const request: DeepSeekRequest = {
      model,
      messages,
      max_tokens: doubleBudget ? budget * 2 : budget,
      response_format: { type: 'json_object' },
      ...(thinking
        ? { thinking: { type: 'enabled' }, reasoning_effort: reasoning }
        : { thinking: { type: 'disabled' }, temperature: 0.2 })
    };
    // The SDK forwards unknown fields as they are.
    return request as CompletionRequest;
  },
  readAnswer(completion) {
    const choice = completion.choices[0];
    const message = choice?.message as DeepSeekMessage | undefined;
    return {
      content: message?.content || '',
      reasoning: message?.reasoning_content,
      truncated: choice?.finish_reason === 'length'
    };
  }
};

/** OpenAI always thinks: it only takes the effort and its own output cap, no sampling settings. */
const openaiAdapter: ProviderAdapter = {
  provider: 'openai',
  label: PROVIDER_LABELS.openai,
  apiKeyEnv: 'OPENAI_API_KEY',
  thinks: () => true,
  buildRequest({ model, reasoning }, messages, doubleBudget) {
    return {
      model,
      messages,
      max_completion_tokens: doubleBudget ? OPENAI_MAX_TOKENS * 2 : OPENAI_MAX_TOKENS,
      response_format: { type: 'json_object' },
      ...(reasoning === 'off'
        ? {}
        : { reasoning_effort: reasoning as CompletionRequest['reasoning_effort'] })
    };
  },
  readAnswer(completion) {
    const choice = completion.choices[0];
    return {
      content: choice?.message?.content || '',
      truncated: choice?.finish_reason === 'length'
    };
  }
};

const ADAPTERS: Readonly<Record<AiProvider, ProviderAdapter>> = {
  deepseek: deepseekAdapter,
  openai: openaiAdapter
};

export function providerAdapter(provider: AiProvider): ProviderAdapter {
  return ADAPTERS[provider];
}

/** The adapter of the provider that serves a model. */
export function adapterFor(model: StepModel['model']): ProviderAdapter {
  return ADAPTERS[MODEL_INFO[model].provider];
}

/** One JSON-mode request for a step's model. The schema is still validated locally. */
export function completionRequest(
  model: StepModel,
  messages: Messages,
  doubleBudget: boolean
): CompletionRequest {
  return adapterFor(model.model).buildRequest(model, messages, doubleBudget);
}
