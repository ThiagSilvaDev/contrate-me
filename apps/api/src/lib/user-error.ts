import { HttpError } from './http-error.js';
import { classifyProviderError, InvalidAiResponseError } from './ai-errors.js';

export interface UserError {
  message: string;
  /** False where trying again cannot help until the user changes something. */
  retryable: boolean;
  code?: string;
}

/**
 * What the chat shows for a failure, decided by the error's type: provider and
 * internal messages stay in the log. `HttpError` messages are already written for
 * the user, and provider failures (`AiProviderError`, or a raw SDK error) map to a
 * fixed pt-BR message per kind.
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
  const provider = classifyProviderError(err);
  if (provider) return { message: provider.userMessage, retryable: provider.retryable };
  return { message: 'Algo deu errado por aqui. Tente de novo.', retryable: true };
}
