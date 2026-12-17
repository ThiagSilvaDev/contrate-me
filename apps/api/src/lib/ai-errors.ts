import OpenAI from 'openai';

/** The model's answer was blank, cut short or not the JSON asked for, even after the retry. */
export class InvalidAiResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidAiResponseError';
  }
}

/** Why a provider request failed, in the terms the user can act on. */
export type AiProviderErrorKind =
  | 'auth'
  | 'quota'
  | 'rate_limit'
  | 'timeout'
  | 'server'
  | 'network'
  | 'rejected';

/** What the chat shows for each kind, and whether trying again can help. */
const PROVIDER_ERROR_COPY: Readonly<
  Record<AiProviderErrorKind, { message: string; retryable: boolean }>
> = {
  auth: {
    message: 'O provedor de IA recusou a chave de acesso. Confira a chave em Configurações.',
    retryable: false
  },
  quota: {
    message:
      'A conta do provedor de IA está sem saldo. Adicione créditos no site dele ou escolha outro modelo.',
    retryable: false
  },
  rate_limit: {
    message: 'O provedor de IA recebeu pedidos demais. Aguarde um minuto e tente de novo.',
    retryable: true
  },
  timeout: { message: 'A IA demorou demais para responder. Tente de novo.', retryable: true },
  server: {
    message: 'O provedor de IA está com problemas. Tente de novo em alguns minutos.',
    retryable: true
  },
  network: {
    message: 'Não consegui falar com o provedor de IA. Confira sua internet e tente de novo.',
    retryable: true
  },
  rejected: {
    message: 'O provedor de IA não aceitou este pedido. Tente de novo ou escolha outro modelo.',
    retryable: true
  }
};

/**
 * A failed provider request, classified. The message keeps the provider's own text for
 * the log; `userMessage` is what the user reads.
 */
export class AiProviderError extends Error {
  constructor(
    readonly kind: AiProviderErrorKind,
    readonly status?: number,
    cause?: unknown
  ) {
    const detail = cause instanceof Error ? `: ${cause.message}` : '';
    super(`AI provider request failed (${kind}${status ? ` ${status}` : ''})${detail}`, { cause });
    this.name = 'AiProviderError';
  }

  get userMessage(): string {
    return PROVIDER_ERROR_COPY[this.kind].message;
  }

  get retryable(): boolean {
    return PROVIDER_ERROR_COPY[this.kind].retryable;
  }
}

function kindFromStatus(status: number | undefined, code: unknown): AiProviderErrorKind {
  // OpenAI reports an empty balance as a rate limit with its own code.
  if (status === 402 || code === 'insufficient_quota') return 'quota';
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limit';
  if (status === 408 || status === 504) return 'timeout';
  if (status !== undefined && status >= 500) return 'server';
  return 'rejected';
}

/**
 * Classifies an error thrown by the OpenAI SDK (used for both providers). Returns
 * undefined for anything else, including a request the user stopped.
 */
export function classifyProviderError(err: unknown): AiProviderError | undefined {
  if (err instanceof AiProviderError) return err;
  if (err instanceof OpenAI.APIUserAbortError) return undefined;
  if (err instanceof OpenAI.APIConnectionTimeoutError) {
    return new AiProviderError('timeout', undefined, err);
  }
  if (err instanceof OpenAI.APIConnectionError) {
    return new AiProviderError('network', undefined, err);
  }
  if (err instanceof OpenAI.APIError) {
    return new AiProviderError(kindFromStatus(err.status, err.code), err.status, err);
  }
  return undefined;
}
