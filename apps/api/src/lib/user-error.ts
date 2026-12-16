import OpenAI from 'openai';
import { HttpError } from './http-error.js';

/** The model's answer was blank, cut short or not the JSON asked for, even after the retry. */
export class InvalidAiResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidAiResponseError';
  }
}

export interface UserError {
  message: string;
  /** False where trying again cannot help until the user changes something. */
  retryable: boolean;
  code?: string;
}

function providerError(status: number | undefined, code: unknown): UserError {
  // OpenAI reports an empty balance as a rate limit with its own code.
  if (status === 402 || code === 'insufficient_quota') {
    return {
      message:
        'A conta do provedor de IA está sem saldo. Adicione créditos no site dele ou escolha outro modelo.',
      retryable: false
    };
  }
  if (status === 401 || status === 403) {
    return {
      message: 'O provedor de IA recusou a chave de acesso. Confira a chave em Configurações.',
      retryable: false
    };
  }
  if (status === 429) {
    return {
      message: 'O provedor de IA recebeu pedidos demais. Aguarde um minuto e tente de novo.',
      retryable: true
    };
  }
  if (status === 408 || status === 504) {
    return { message: 'A IA demorou demais para responder. Tente de novo.', retryable: true };
  }
  if (status !== undefined && status >= 500) {
    return {
      message: 'O provedor de IA está com problemas. Tente de novo em alguns minutos.',
      retryable: true
    };
  }
  return {
    message: 'O provedor de IA não aceitou este pedido. Tente de novo ou escolha outro modelo.',
    retryable: true
  };
}

/**
 * What the chat shows for a failure, decided by the error's type and status: provider
 * and internal messages stay in the log. `HttpError` messages are already written for
 * the user.
 */
export function toUserError(err: unknown): UserError {
  if (err instanceof HttpError) {
    return {
      message: err.message,
      retryable: err.retryable,
      ...(err.code ? { code: err.code } : {})
    };
  }
  if (err instanceof InvalidAiResponseError) {
    return {
      message:
        'A IA devolveu uma resposta incompleta. Tente de novo ou, se continuar, escolha outro modelo.',
      retryable: true
    };
  }
  if (err instanceof OpenAI.APIConnectionTimeoutError) return providerError(408, undefined);
  if (err instanceof OpenAI.APIConnectionError) {
    return {
      message: 'Não consegui falar com o provedor de IA. Confira sua internet e tente de novo.',
      retryable: true
    };
  }
  if (err instanceof OpenAI.APIError) return providerError(err.status, err.code);
  return { message: 'Algo deu errado por aqui. Tente de novo.', retryable: true };
}
