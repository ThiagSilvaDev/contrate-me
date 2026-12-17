import type {
  ApplicationDetail,
  ChatCompareResult,
  ChatManualEditInput,
  ChatManualItemsInput,
  ChatMutationResult,
  ChatThread,
  ChatTurnEvent,
  ChatTurnInput,
  ChatUndoInput,
  RequirementFocusInput
} from '@contrate-me/shared';
import { parseJsonOrNull, patchJson, postJson, reachServer, request, toApiError } from './http.js';
import { readSseStream } from './sse.js';

/** Fields a turn request may send; the server fills the defaults. */
export type ChatTurnPayload = Partial<Omit<ChatTurnInput, 'text'>> & { text?: string };

/**
 * Reads the events of one chat turn until the stream ends. Aborting the signal only
 * stops reading: the turn goes on unless `stopTurn` ends it.
 */
async function streamTurn(
  url: string,
  /** Starts a turn; null follows one already running. */
  payload: ChatTurnPayload | null,
  onEvent: (event: ChatTurnEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  await reachServer(async () => {
    const accept = { Accept: 'text/event-stream' };
    const res = await fetch(
      url,
      payload
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...accept },
            body: JSON.stringify(payload),
            signal
          }
        : { headers: accept, signal }
    );
    if (!res.ok || !res.body) {
      throw toApiError(res.status, parseJsonOrNull(await res.text()));
    }
    await readSseStream<ChatTurnEvent>(res, onEvent);
  }, signal);
}

const turnUrl = (turnId: string) => `/api/chat/turns/${encodeURIComponent(turnId)}`;
const chatUrl = (id: string) => `/api/applications/${encodeURIComponent(id)}/chat`;

export const chatApi = {
  getChat: (id: string) => request<ChatThread>(chatUrl(id)),

  /** The first message of a new application: a job URL or the posting text. */
  startChat: (
    payload: ChatTurnPayload,
    onEvent: (event: ChatTurnEvent) => void,
    signal?: AbortSignal
  ) => streamTurn('/api/applications/chat', payload, onEvent, signal),

  sendChat: (
    id: string,
    payload: ChatTurnPayload,
    onEvent: (event: ChatTurnEvent) => void,
    signal?: AbortSignal
  ) => streamTurn(chatUrl(id), payload, onEvent, signal),

  /** Reads a turn the server is running from its first event, after a reload or a drop. */
  followTurn: (turnId: string, onEvent: (event: ChatTurnEvent) => void, signal?: AbortSignal) =>
    streamTurn(`${turnUrl(turnId)}/events`, null, onEvent, signal),

  stopTurn: (turnId: string) => postJson<{ ok: true }>(`${turnUrl(turnId)}/stop`),

  /** How the next draft or edit treats a requirement. */
  setRequirementFocus: (id: string, input: RequirementFocusInput) =>
    patchJson<ApplicationDetail>(`/api/applications/${encodeURIComponent(id)}/fit/focus`, input),

  /** Shows, hides or moves résumé items without the AI. */
  manualItems: (id: string, input: ChatManualItemsInput) =>
    postJson<ChatMutationResult>(`${chatUrl(id)}/manual-items`, input),

  restoreCheckpoint: (id: string, checkpointId: string) =>
    postJson<ChatMutationResult>(`${chatUrl(id)}/restore`, { checkpointId }),

  /** Undoes changes of one message; whatever changed after it stays. */
  undoChanges: (id: string, input: ChatUndoInput) =>
    postJson<ChatMutationResult>(`${chatUrl(id)}/undo`, input),

  /** What changed from one stored version to another. */
  compareVersions: (id: string, from: string, to: string) =>
    request<ChatCompareResult>(`${chatUrl(id)}/compare?${new URLSearchParams({ from, to })}`),

  manualEdit: (id: string, input: ChatManualEditInput) =>
    postJson<ChatMutationResult>(`${chatUrl(id)}/manual-edit`, input)
};
