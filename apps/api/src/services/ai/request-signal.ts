import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * The stop signal of the chat turn that is running. The AI client reads it, so stopping a
 * turn cancels its provider request without passing the signal through every step.
 */
export const requestSignal = new AsyncLocalStorage<AbortSignal>();
