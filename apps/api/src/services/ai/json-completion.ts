import type OpenAI from 'openai';
import type { z } from 'zod';
import { stepModel, type AiProvider, type AiStep, type ModelChoice } from '@contrate-me/shared';
import { classifyProviderError, InvalidAiResponseError } from '../../lib/ai-errors.js';
import { HttpError } from '../../lib/http-error.js';
import { countRejections, tokenUsage, type AiCallUsage, type RetryReason } from './ai-usage.js';
import type { RewriteRejection } from './evidence-guard.js';
import { parseModelJson } from './model-json.js';
import { rejectedRewritesFeedback } from './prompts.js';
import { adapterFor, providerAdapter } from './provider-adapters.js';
import { requestSignal } from './request-signal.js';
import {
  isRetryableTransportError,
  transportRetryDelayMs,
  type AiRequestPolicy
} from './request-policy.js';

function sleepWithSignal(ms: number, signal: AbortSignal | undefined): Promise<void> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export type ChatClient = Pick<OpenAI, 'chat'>;

/** Asks for a better version of a valid answer. */
export interface RetryFeedback {
  reason: RetryReason;
  /** What the model is told. */
  message: string;
  rejections?: RewriteRejection[];
}

export const rejectedRewrites = (rejections: RewriteRejection[]): RetryFeedback => ({
  reason: 'rejected_rewrites',
  message: rejectedRewritesFeedback(rejections),
  rejections
});

export interface JsonCompletionOptions {
  getApiKey: (provider: AiProvider) => string | Promise<string>;
  baseUrls: Readonly<Record<AiProvider, string>>;
  clientFactory: (apiKey: string, baseUrl: string) => ChatClient;
  logUsage: (usage: AiCallUsage) => void;
  policy: AiRequestPolicy;
  /** Soft monthly budget check run before each provider request. */
  checkBudget?: () => Promise<unknown>;
}

/** One JSON step: the prompts, the expected shape and an optional request for a better answer. */
export interface JsonStep<T extends z.ZodTypeAny> {
  step: AiStep;
  model: ModelChoice;
  systemPrompt: string;
  userPrompt: string;
  schema: T;
  /** Inspects the first valid answer and may ask the model once for a better one. */
  retryFeedback?: (data: z.infer<T>) => RetryFeedback | undefined;
}

export interface JsonResult<T> {
  data: T;
  reasoningContent?: string;
  /** The first valid answer, when `retryFeedback` asked for this one to replace it. */
  previous?: T;
}

/**
 * Runs JSON-mode completions with bounded time and attempts. An unusable answer
 * (truncated, empty, not JSON, wrong shape) is retried once with feedback in the same
 * conversation; a valid one may be retried once to improve it, and stands if that
 * retry fails.
 */
export class JsonCompletion {
  constructor(private readonly options: JsonCompletionOptions) {}

  private async client(provider: AiProvider): Promise<ChatClient> {
    const adapter = providerAdapter(provider);
    const apiKey = (await this.options.getApiKey(provider)).trim();
    if (!apiKey) {
      throw new HttpError(
        400,
        `Chave da ${adapter.label} API não configurada. Defina ${adapter.apiKeyEnv} no arquivo .env ou na tela de Configurações.`,
        { code: 'MISSING_API_KEY' }
      );
    }
    return this.options.clientFactory(apiKey, this.options.baseUrls[provider]);
  }

  async run<T extends z.ZodTypeAny>({
    step,
    model: choice,
    systemPrompt,
    userPrompt,
    schema,
    retryFeedback
  }: JsonStep<T>): Promise<JsonResult<z.infer<T>>> {
    const { logUsage, policy } = this.options;
    const model = stepModel(step, choice);
    const adapter = adapterFor(model.model);
    const client = await this.client(adapter.provider);
    const limits = adapter.thinks(model) ? policy.thinking : policy.direct;
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    let lastError = '';
    let truncated = false;
    // A valid first answer that `retryFeedback` asked to improve.
    let first: { data: z.infer<T>; reasoningContent?: string } | undefined;

    for (let attempt = 0; attempt < policy.maxAttempts; attempt++) {
      await this.options.checkBudget?.();
      const signal = requestSignal.getStore();
      let completion!: OpenAI.Chat.Completions.ChatCompletion;
      let transportAttempt = 1;
      let durationMs = 0;

      for (let retry = 0; retry <= limits.maxRetries; retry++) {
        transportAttempt = retry + 1;
        const startedAt = performance.now();
        const base = {
          step,
          provider: adapter.provider,
          ...model,
          attempt: attempt + 1,
          transportAttempt
        };
        try {
          // Transport retries happen in the app so every provider attempt is recorded.
          completion = await client.chat.completions.create(
            adapter.buildRequest(model, messages, truncated),
            { signal, timeout: limits.timeoutMs, maxRetries: 0 }
          );
          durationMs = Math.round(performance.now() - startedAt);
          break;
        } catch (err) {
          durationMs = Math.round(performance.now() - startedAt);
          // A stop is not a provider failure: record the abort and let the caller see it as thrown.
          if (signal?.aborted) {
            logUsage({ ...base, outcome: 'aborted', durationMs });
            throw err;
          }
          const classified = classifyProviderError(err);
          logUsage({
            ...base,
            outcome: 'failed',
            ...(classified
              ? {
                  errorKind: classified.kind,
                  ...(classified.status !== undefined ? { httpStatus: classified.status } : {})
                }
              : {}),
            durationMs
          });
          if (
            classified &&
            isRetryableTransportError(classified.kind) &&
            retry < limits.maxRetries
          ) {
            await sleepWithSignal(transportRetryDelayMs(retry, err), signal);
            continue;
          }
          throw classified ?? err;
        }
      }

      const usage = {
        step,
        provider: adapter.provider,
        ...model,
        attempt: attempt + 1,
        transportAttempt,
        durationMs,
        ...tokenUsage(completion.usage)
      };
      const answer = adapter.readAnswer(completion);
      truncated = answer.truncated;
      // The retry feedback refers to this answer, so it stays in the conversation.
      // Only the content is sent back: DeepSeek rejects reasoning_content as input.
      const assistant = {
        role: 'assistant' as const,
        content: answer.content.trim() ? answer.content : '(empty response)'
      };

      const canRetry = attempt + 1 < policy.maxAttempts;
      const parsed = parseModelJson(answer.content, schema, { truncated });
      if (!parsed.ok) {
        lastError = parsed.userError;
        logUsage({
          ...usage,
          outcome: canRetry ? 'retried' : 'failed',
          retryReason: parsed.reason,
          ...(parsed.reason === 'schema' ? { schemaIssues: parsed.detail } : {})
        });
        messages.push(assistant, { role: 'user', content: parsed.modelFeedback });
        continue;
      }

      const feedback = attempt === 0 && canRetry ? retryFeedback?.(parsed.value) : undefined;
      if (!feedback) {
        logUsage({ ...usage, outcome: 'accepted' });
        return { data: parsed.value, reasoningContent: answer.reasoning, previous: first?.data };
      }
      first = { data: parsed.value, reasoningContent: answer.reasoning };
      messages.push(assistant, { role: 'user', content: feedback.message });
      logUsage({
        ...usage,
        outcome: 'retried',
        retryReason: feedback.reason,
        ...(feedback.rejections ? { rejections: countRejections(feedback.rejections) } : {})
      });
    }

    // The improvement retry failed: the first valid answer still stands.
    if (first) return first;
    throw new InvalidAiResponseError(
      `${adapter.label} não retornou JSON válido após retry: ${lastError}`
    );
  }
}
