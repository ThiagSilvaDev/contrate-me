import type { OutgoingHttpHeaders } from 'node:http';
import type { FastifyReply } from 'fastify';

export interface SseStream<T> {
  send(event: T): void;
  close(): void;
}

/** Comment lines keep proxies and browsers from dropping a stream that waits on the AI. */
const HEARTBEAT_MS = 15_000;

export function openSseStream<T>(reply: FastifyReply): SseStream<T> {
  reply.hijack();
  reply.raw.writeHead(200, {
    // Fastify no longer sends the headers set so far, such as the cookie of a renewed session.
    ...(reply.getHeaders() as OutgoingHttpHeaders),
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive'
  });

  const write = (chunk: string): void => {
    // The client may have gone away (a stopped chat turn): writes are dropped.
    if (!reply.raw.writableEnded && !reply.raw.destroyed) reply.raw.write(chunk);
  };
  const heartbeat = setInterval(() => write(': ping\n\n'), HEARTBEAT_MS);
  reply.raw.on('close', () => clearInterval(heartbeat));

  return {
    send(event: T): void {
      write(`data: ${JSON.stringify(event)}\n\n`);
    },
    close(): void {
      clearInterval(heartbeat);
      if (!reply.raw.writableEnded) {
        reply.raw.end();
      }
    }
  };
}
