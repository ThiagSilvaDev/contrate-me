import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  ChatApplicationTurnInputSchema,
  ChatCompareQuerySchema,
  ChatManualEditInputSchema,
  ChatManualItemsInputSchema,
  ChatRestoreInputSchema,
  ChatTurnInputSchema,
  ChatUndoInputSchema,
  RequirementFocusInputSchema,
  type ChatTurnEvent
} from '@contrate-me/shared';
import { HttpError, parseBodyOrThrow } from '../lib/http-error.js';
import { openSseStream } from '../lib/sse.js';
import { toUserError } from '../lib/user-error.js';
import type { ChatEmit, ChatService } from '../services/chat/chat-service.js';
import type { ChatTurns } from '../services/chat/chat-turns.js';
import type { ForUser } from '../services/for-user.js';
import { userOf } from './access-guard.js';

/**
 * Streams a turn as server-sent events, from its start. Closing the connection only
 * stops listening: the turn goes on until it ends or is stopped.
 */
async function streamTurn(
  reply: FastifyReply,
  turns: ChatTurns,
  userId: string,
  turnId: string
): Promise<void> {
  turns.require(userId, turnId);
  const left = new AbortController();
  reply.raw.on('close', () => left.abort());
  const stream = openSseStream<ChatTurnEvent>(reply);
  let ended = false;
  const send: ChatEmit = (event) => {
    ended ||= event.type === 'done' || event.type === 'error';
    stream.send(event);
  };
  try {
    await turns.follow(userId, turnId, send, left.signal);
  } finally {
    // An answer cut by a restart has to look like a lost connection: the page then asks again
    // and finds what was stored. A normal end would say that it is over.
    if (turns.closing && !ended) reply.raw.destroy();
    else stream.close();
  }
}

export function registerChatRoutes(
  app: FastifyInstance,
  chatOf: ForUser<ChatService>,
  turns: ChatTurns
): void {
  const chat = (request: FastifyRequest) => chatOf(userOf(request).id);

  /** A failure nobody foresaw still reaches the page as an event. */
  const reporting =
    (run: (emit: ChatEmit, signal: AbortSignal) => Promise<void>) =>
    async (emit: ChatEmit, signal: AbortSignal): Promise<void> => {
      try {
        await run(emit, signal);
      } catch (err) {
        app.log.error({ err }, 'Chat turn failed');
        const { message, code } = toUserError(err);
        emit({ type: 'error', message, ...(code ? { code } : {}) });
      }
    };

  app.get<{ Params: { id: string } }>('/api/applications/:id/chat', async (request) => {
    const activeTurnId = turns.activeFor(userOf(request).id, request.params.id);
    return {
      ...(await chat(request).getThread(request.params.id)),
      ...(activeTurnId ? { activeTurnId } : {})
    };
  });

  // Follows a running turn again, from its first event.
  app.get<{ Params: { turnId: string } }>(
    '/api/chat/turns/:turnId/events',
    async (request, reply) => streamTurn(reply, turns, userOf(request).id, request.params.turnId)
  );

  app.post<{ Params: { turnId: string } }>('/api/chat/turns/:turnId/stop', async (request) => {
    turns.stop(userOf(request).id, request.params.turnId);
    return { ok: true };
  });

  // The first message of a new application: the posting text.
  app.post('/api/applications/chat', async (request, reply) => {
    const input = parseBodyOrThrow(ChatTurnInputSchema, request.body, 'Mensagem inválida');
    if (!input.text) throw new HttpError(400, 'Cole o link ou o texto da vaga.');
    const userId = userOf(request).id;
    const turnId = turns.start(
      userId,
      reporting((emit, signal) => chat(request).startApplication(input, emit, signal)),
      { id: input.turnId }
    );
    await streamTurn(reply, turns, userId, turnId);
  });

  app.post<{ Params: { id: string } }>('/api/applications/:id/chat', async (request, reply) => {
    const input = parseBodyOrThrow(
      ChatApplicationTurnInputSchema,
      request.body,
      'Mensagem inválida'
    );
    // Unknown applications and turns that cannot run fail as plain JSON before the stream opens.
    const { id } = request.params;
    await chat(request).getThread(id);
    await chat(request).assertCanRun(id, input);
    const userId = userOf(request).id;
    const turnId = turns.start(
      userId,
      reporting((emit, signal) => chat(request).runTurn(id, input, emit, signal)),
      { id: input.turnId, applicationId: id }
    );
    await streamTurn(reply, turns, userId, turnId);
  });

  app.patch<{ Params: { id: string } }>('/api/applications/:id/fit/focus', async (request) => {
    const input = parseBodyOrThrow(
      RequirementFocusInputSchema,
      request.body,
      'Prioridade inválida'
    );
    return chat(request).setFocus(request.params.id, input);
  });

  app.post<{ Params: { id: string } }>(
    '/api/applications/:id/chat/manual-items',
    async (request) => {
      const input = parseBodyOrThrow(ChatManualItemsInputSchema, request.body, 'Itens inválidos');
      return chat(request).manualItems(request.params.id, input);
    }
  );

  app.post<{ Params: { id: string } }>('/api/applications/:id/chat/restore', async (request) => {
    const { checkpointId } = parseBodyOrThrow(
      ChatRestoreInputSchema,
      request.body,
      'Versão inválida'
    );
    return chat(request).restore(request.params.id, checkpointId);
  });

  app.post<{ Params: { id: string } }>('/api/applications/:id/chat/undo', async (request) => {
    const input = parseBodyOrThrow(ChatUndoInputSchema, request.body, 'Alteração inválida');
    return chat(request).undo(request.params.id, input);
  });

  app.get<{ Params: { id: string } }>('/api/applications/:id/chat/compare', async (request) => {
    const { from, to } = parseBodyOrThrow(
      ChatCompareQuerySchema,
      request.query,
      'Escolha duas versões para comparar'
    );
    return chat(request).compare(request.params.id, from, to);
  });

  app.post<{ Params: { id: string } }>(
    '/api/applications/:id/chat/manual-edit',
    async (request) => {
      const input = parseBodyOrThrow(ChatManualEditInputSchema, request.body, 'Edição inválida');
      return chat(request).manualEdit(request.params.id, input);
    }
  );
}
