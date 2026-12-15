import type { FastifyReply } from 'fastify';

export interface SseStream<T> {
  send(event: T): void;
  close(): void;
}

export function openSseStream<T>(reply: FastifyReply): SseStream<T> {
  reply.hijack();
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive'
  });

  return {
    send(event: T): void {
      // The client may have gone away (a stopped chat turn): writes are dropped.
      if (!reply.raw.writableEnded && !reply.raw.destroyed) {
        reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    },
    close(): void {
      if (!reply.raw.writableEnded) {
        reply.raw.end();
      }
    }
  };
}
