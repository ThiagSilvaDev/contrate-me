import { expect } from 'vitest';
import type { ChatCard, ChatMessage, ChatThread, ChatTurnEvent } from '@contrate-me/shared';
import type { ApiClient } from '../dev/sign-in.js';

/** A job text the API accepts, for tests that only need some application. */
export const JOB_TEXT =
  'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js e Docker com foco em APIs confiáveis e escaláveis.';

/** The events of a finished turn, read from its server-sent events body. */
export function parseEvents(body: string): ChatTurnEvent[] {
  return body
    .split('\n\n')
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.startsWith('data: '))
    .map((chunk) => JSON.parse(chunk.slice('data: '.length)) as ChatTurnEvent);
}

export function messagesOf(events: ChatTurnEvent[]): ChatMessage[] {
  return events.flatMap((event) => (event.type === 'message' ? [event.message] : []));
}

/** Every card of one kind, in the order the messages show them. */
export function cardsOf<K extends ChatCard['kind']>(messages: ChatMessage[], kind: K) {
  return messages.flatMap(({ cards }) =>
    cards.filter((card): card is Extract<ChatCard, { kind: K }> => card.kind === kind)
  );
}

/** Stores an application whose job was read, without a chat turn; returns its id. */
export async function createApplication(app: ApiClient, rawJobText = JOB_TEXT): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/applications',
    payload: { rawJobText }
  });
  expect(res.statusCode).toBe(201);
  return res.json().id;
}

/** Runs a chat turn to its end and returns everything it streamed. */
export async function runTurn(
  app: ApiClient,
  url: string,
  payload: object
): Promise<ChatTurnEvent[]> {
  const res = await app.inject({ method: 'POST', url, payload });
  expect(res.statusCode).toBe(200);
  expect(res.headers['content-type']).toContain('text/event-stream');
  return parseEvents(res.body);
}

/** Sends a new job to the chat and runs its first turn, up to the evidence questions. */
export async function startApplication(
  app: ApiClient
): Promise<{ id: string; events: ChatTurnEvent[] }> {
  const events = await runTurn(app, '/api/applications/chat', { text: JOB_TEXT });
  return { id: messagesOf(events)[0]!.applicationId, events };
}

export async function threadOf(app: ApiClient, id: string): Promise<ChatThread> {
  const res = await app.inject({ method: 'GET', url: `/api/applications/${id}/chat` });
  expect(res.statusCode).toBe(200);
  return res.json();
}
