import { MODEL_OPTIONS, type ModelOption } from '@vitfolio/shared';
import { appState } from '$lib/app-state.svelte.js';

/**
 * Whether the AI can run: with the chosen model, only after choosing another one, or not at
 * all because the server has no key for any of them.
 */
export type AiAccess = 'ready' | 'other-model' | 'none';

const canRun = (model: ModelOption): boolean => !appState.missingKeys(model).length;

/** Follows the rule the chat uses to block itself. Until the settings load, the AI can run. */
export function aiAccess(model = appState.settings?.defaultModel): AiAccess {
  if (!model || canRun(model)) return 'ready';
  return MODEL_OPTIONS.some(canRun) ? 'other-model' : 'none';
}
