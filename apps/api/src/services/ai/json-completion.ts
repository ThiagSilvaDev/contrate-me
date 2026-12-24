import type OpenAI from 'openai';
import type { z } from 'zod';
import { stepModel, type AiProvider, type AiStep, type ModelChoice } from '@vitfolio/shared';
import {
  AiProviderError,
  classifyProviderError,
  InvalidAiResponseError
} from '../../lib/ai-errors.js';
import { HttpError } from '../../lib/http-error.js';
import {
  assumedTokens,
  countRejections,
  tokenUsage,
  type AiCallUsage,
  type RetryReason
} from './ai-usage.js';
import type { RewriteRejection } from './evidence-guard.js';
import { parseModelJson } from './model-json.js';
import { rejectedRewritesFeedback } from './prompts.js';
import { adapterFor, providerAdapter, type CompletionRequest } from './provider-adapters.js';
import { requestSignal } from './request-signal.js';
import {
  isRetryableTransportError,
  transportRetryDelayMs,
  type AiRequestLimits,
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

/** Runs one AI step, possibly after waiting for others to end. */
export type StepRunner = <T>(step: () => Promise<T>) => Promise<T>;

/**
 * Longest prompt sent, in characters: about 50 thousand tokens, several times what a full
 * profile and a long chat need. Keeps the price of one request within bounds.
 */
export const MAX_PROMPT_LENGTH = 200_000;

/** A long answer already has the larger limits, and none of it can be left out. */
const LONG_ANSWER_TRUNCATED =
  'The previous response was cut off because it was too long. Redo the whole task as compact JSON: no indentation or line breaks, and nothing besides the requested fields.';

export interface JsonCompletionOptions {
  getApiKey: (provider: AiProvider) => string | Promise<string>;
  baseUrls: Readonly<Record<AiProvider, string>>;
  clientFactory: (apiKey: string, baseUrl: string) => ChatClient;
  logUsage: (usage: AiCallUsage) => void;
  policy: AiRequestPolicy;
  /** Throws when the caller has no budget left; runs before each provider request. */
  checkBudget?: () => Promise<unknown>;
  /** Runs a whole step when its caller may start another one. */
  runStep?: StepRunner;
}

/** One JSON step: the prompts, the expected shape and an optional request for a better answer. */
export interface JsonStep<T extends z.ZodTypeAny> {
  step: AiStep;
  model: ModelChoice;
  systemPrompt: string;
  userPrompt: string;
  schema: T;
  /** The answer repeats most of the input, so it gets the larger output and time limits at once. */
  longAnswer?: boolean;
  /** Inspects the first valid answer and may ask the model once for a better one. */
  retryFeedback?: (data: z.infer<T>) => RetryFeedback | undefined;
}

export interface JsonResult<T> {
  data: T;
  reasoningContent?: string;
  /** The first valid answer, when `retryFeedback` asked for this one to replace it. */
  previous?: T;
}

/** What identifies one model call in the usage records. */
type CallInfo = Pick<AiCallUsage, 'step' | 'provider' | 'model' | 'reasoning' | 'attempt'>;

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
        `Falta a chave da API (${adapter.label}). Escolha outro modelo ou fale com quem administra o app.`,
        { code: 'MISSING_API_KEY' }
      );
    }
    return this.options.clientFactory(apiKey, this.options.baseUrls[provider]);
  }

  async run<T extends z.ZodTypeAny>(step: JsonStep<T>): Promise<JsonResult<z.infer<T>>> {
    if (step.systemPrompt.length + step.userPrompt.length > MAX_PROMPT_LENGTH) {
      throw new HttpError(
        413,
        'Seu perfil ficou grande demais para a IA. Remova o que não usa e tente de novo.',
        { code: 'PROMPT_TOO_LARGE' }
      );
    }
    const { runStep = (start) => start() } = this.options;
    return await runStep(() => this.complete(step));
  }

  /**
   * One model call, repeated while its transport fails and may recover. That happens here
   * and not in the SDK so that every request is recorded and has the budget checked first.
   */
  private async send(
    client: ChatClient,
    request: CompletionRequest,
    { timeoutMs, maxRetries }: AiRequestLimits,
    call: CallInfo
  ) {
    const { logUsage, checkBudget } = this.options;
    const signal = requestSignal.getStore();
    for (let retry = 0; ; retry++) {
      await checkBudget?.();
      signal?.throwIfAborted();
      const startedAt = performance.now();
      const finished = () => ({
        ...call,
        transportAttempt: retry + 1,
        durationMs: Math.round(performance.now() - startedAt)
      });
      // The SDK's own limit ends when the headers arrive, and DeepSeek sends them at once, with
      // empty lines until the answer is ready.
      const limit = AbortSignal.timeout(timeoutMs);
      try {
        const completion = await client.chat.completions.create(request, {
          signal: signal ? AbortSignal.any([signal, limit]) : limit,
          timeout: timeoutMs,
          maxRetries: 0
        });
        return { completion, usage: { ...finished(), ...tokenUsage(completion.usage) } };
      } catch (err) {
        const usage = finished();
        // A stop is not a provider failure: record the abort and let the caller see it as thrown.
        if (signal?.aborted) {
          logUsage({
            ...usage,
            outcome: 'aborted',
            assumedTokens: assumedTokens(request, usage.durationMs)
          });
          throw err;
        }
        const known = limit.aborted
          ? new AiProviderError('timeout', undefined, err)
          : classifyProviderError(err);
        // The SDK has no type for an answer that was cut halfway.
        const failure = known ?? new AiProviderError('network', undefined, err);
        // Given up on from here, or cut while it arrived: the provider may charge for both.
        const mayCost = !known || (known.kind === 'timeout' && known.status === undefined);
        logUsage({
          ...usage,
          outcome: 'failed',
          errorKind: failure.kind,
          ...(failure.status !== undefined ? { httpStatus: failure.status } : {}),
          ...(mayCost ? { assumedTokens: assumedTokens(request, usage.durationMs) } : {})
        });
        if (!isRetryableTransportError(failure.kind) || retry >= maxRetries) throw failure;
        await sleepWithSignal(transportRetryDelayMs(retry, err), signal);
      }
    }
  }

  private async complete<T extends z.ZodTypeAny>({
    step,
    model: choice,
    systemPrompt,
    userPrompt,
    schema,
    longAnswer = false,
    retryFeedback
  }: JsonStep<T>): Promise<JsonResult<z.infer<T>>> {
    const { logUsage, policy } = this.options;
    const model = stepModel(step, choice);
    const adapter = adapterFor(model.model);
    const client = await this.client(adapter.provider);
    const limits = longAnswer || adapter.thinks(model) ? policy.thinking : policy.direct;
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    let lastError = '';
    let truncated = false;
    // A valid first answer that `retryFeedback` asked to improve.
    let first: { data: z.infer<T>; reasoningContent?: string } | undefined;

    for (let attempt = 0; attempt < policy.maxAttempts; attempt++) {
      let sent: Awaited<ReturnType<typeof this.send>>;
      try {
        sent = await this.send(
          client,
          adapter.buildRequest(model, messages, longAnswer || truncated),
          limits,
          {
            step,
            provider: adapter.provider,
            ...model,
            attempt: attempt + 1
          }
        );
      } catch (err) {
        // Only the improvement failed, unless the person stopped it.
        if (first && !requestSignal.getStore()?.aborted) return first;
        throw err;
      }

      const { usage } = sent;
      const answer = adapter.readAnswer(sent.completion);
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
        const shorten = longAnswer && parsed.reason === 'truncated';
        messages.push(assistant, {
          role: 'user',
          content: shorten ? LONG_ANSWER_TRUNCATED : parsed.modelFeedback
        });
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
