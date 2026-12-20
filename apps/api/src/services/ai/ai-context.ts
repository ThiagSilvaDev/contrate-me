import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Identifiers for the application and chat turn that triggered an AI call.
 *
 * Stored implicitly like `requestSignal` so `AiClient` signatures stay unchanged
 * across workflows shared by REST routes and chat turns.
 */
export interface AiBudgetWarning {
  ratio: number;
  spentMicros: number;
  limitMicros: number;
}

export interface AiContext {
  applicationId?: string;
  chatMessageId?: string;
  onBudgetWarning?: (status: AiBudgetWarning) => void;
}

export const aiContext = new AsyncLocalStorage<AiContext>();

export function getAiContext(): AiContext {
  return aiContext.getStore() ?? {};
}

/** Runs `fn` with `patch` merged into any outer AI context (ignoring undefined fields). */
export function withAiContext<T>(patch: AiContext, fn: () => T): T {
  const outer = aiContext.getStore();
  const merged: AiContext = {
    ...outer,
    ...(patch.applicationId !== undefined ? { applicationId: patch.applicationId } : {}),
    ...(patch.chatMessageId !== undefined ? { chatMessageId: patch.chatMessageId } : {}),
    ...(patch.onBudgetWarning !== undefined ? { onBudgetWarning: patch.onBudgetWarning } : {})
  };
  return aiContext.run(merged, fn);
}
