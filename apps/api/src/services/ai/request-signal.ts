import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * The stop signal of the chat turn that is running. The AI client reads it, so stopping a
 * turn cancels its provider request without passing the signal through every step.
 *
 * It stays implicit on purpose: a chat turn reaches the AI through `ApplicationService`
 * workflows that the REST routes share, so an explicit parameter would change every
 * workflow and `AiClient` signature for a value only the chat has. `JsonCompletion`
 * reads it once per request and hands it to the SDK with the request timeout.
 */
export const requestSignal = new AsyncLocalStorage<AbortSignal>();
