import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  ChatApplicationTurnInputSchema,
  ChatCompareQuerySchema,
  ChatManualEditInputSchema,
  ChatRestoreInputSchema,
  ChatTurnInputSchema,
  ChatUndoInputSchema,
  type ChatTurnEvent
} from '@contrate-me/shared';
import { HttpError, parseBodyOrThrow } from '../lib/http-error.js';
import { openSseStream } from '../lib/sse.js';
import { toUserError } from '../lib/user-error.js';
import type { ChatEmit, ChatService } from '../services/chat-service.js';

/**
 * Streams one chat turn as server-sent events. Closing the connection stops the
 * turn: the service drops whatever it would still store.
 */
async function streamTurn(
  reply: FastifyReply,
  run: (emit: ChatEmit, signal: AbortSignal) => Promise<void>
): Promise<void> {
  const controller = new AbortController();
  reply.raw.on('close', () => {
    if (!reply.raw.writableEnded) controller.abort();
  });
  const stream = openSseStream<ChatTurnEvent>(reply);
  try {
    await run((event) => stream.send(event), controller.signal);
  } catch (err) {
    reply.log.error({ err }, 'Chat turn failed');
    const { message, code } = toUserError(err);
    stream.send({ type: 'error', message, ...(code ? { code } : {}) });
  } finally {
    stream.close();
  }
}

export function registerChatRoutes(app: FastifyInstance, chat: ChatService): void {
  app.get<{ Params: { id: string } }>('/api/applications/:id/chat', async (request) => {
    return chat.getThread(request.params.id);
  });

  // The first message of a new application: a job URL or the posting text.
  app.post('/api/applications/chat', async (request, reply) => {
    const input = parseBodyOrThrow(ChatTurnInputSchema, request.body, 'Mensagem inválida');
    if (!input.text) throw new HttpError(400, 'Cole o link ou o texto da vaga.');
    await streamTurn(reply, (emit, signal) => chat.startApplication(input, emit, signal));
  });

  app.post<{ Params: { id: string } }>('/api/applications/:id/chat', async (request, reply) => {
    const input = parseBodyOrThrow(
      ChatApplicationTurnInputSchema,
      request.body,
      'Mensagem inválida'
    );
    // Unknown applications and turns that cannot run fail as plain JSON before the stream opens.
    chat.getThread(request.params.id);
    chat.assertCanRun(request.params.id, input);
    await streamTurn(reply, (emit, signal) => chat.runTurn(request.params.id, input, emit, signal));
  });

  app.post<{ Params: { id: string } }>('/api/applications/:id/chat/restore', async (request) => {
    const { checkpointId } = parseBodyOrThrow(
      ChatRestoreInputSchema,
      request.body,
      'Versão inválida'
    );
    return chat.restore(request.params.id, checkpointId);
  });

  app.post<{ Params: { id: string } }>('/api/applications/:id/chat/undo', async (request) => {
    const input = parseBodyOrThrow(ChatUndoInputSchema, request.body, 'Alteração inválida');
    return chat.undo(request.params.id, input);
  });

  app.get<{ Params: { id: string } }>('/api/applications/:id/chat/compare', async (request) => {
    const { from, to } = parseBodyOrThrow(
      ChatCompareQuerySchema,
      request.query,
      'Escolha duas versões para comparar'
    );
    return chat.compare(request.params.id, from, to);
  });

  app.post<{ Params: { id: string } }>(
    '/api/applications/:id/chat/manual-edit',
    async (request) => {
      const input = parseBodyOrThrow(ChatManualEditInputSchema, request.body, 'Edição inválida');
      return chat.manualEdit(request.params.id, input);
    }
  );
}
