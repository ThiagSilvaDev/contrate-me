import type {
  ChatCompareResult,
  ChatManualEditInput,
  ChatMutationResult,
  ChatThread,
  ChatTurnEvent,
  ChatTurnInput,
  ChatUndoInput
} from '@contrate-me/shared';
import { parseJsonOrNull, postJson, reachServer, request, toApiError } from './http.js';
import { readSseStream } from './sse.js';

/** Fields a turn request may send; the server fills the defaults. */
export type ChatTurnPayload = Partial<Omit<ChatTurnInput, 'text'>> & { text?: string };

/**
 * Posts one chat turn and reads its events until the stream ends. Aborting the
 * signal closes the connection, which stops the turn on the server.
 */
async function streamTurn(
  url: string,
  payload: ChatTurnPayload,
  onEvent: (event: ChatTurnEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  await reachServer(async () => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(payload),
      signal
    });
    if (!res.ok || !res.body) {
      throw toApiError(res.status, parseJsonOrNull(await res.text()));
    }
    await readSseStream<ChatTurnEvent>(res, onEvent);
  }, signal);
}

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
