import { describe, expect, it } from 'vitest';
import { readSseStream } from '../../lib/api/sse.js';

function createStreamResponse(chunks: (string | Uint8Array)[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    }
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream' }
  });
}

describe('readSseStream', () => {
  it('exits cleanly when response has no body', async () => {
    const received: unknown[] = [];
    await readSseStream(new Response(null), (event) => received.push(event));
    expect(received).toEqual([]);
  });

  it('handles partial chunks, CRLF delimiters, multi-line data blocks, and UTF-8 split bytes', async () => {
    const encoder = new TextEncoder();
    const utf8Event = encoder.encode('data: {"stage":"compiling","msg":"Sênior — Ação"}\n\n');
    const splitIndex = utf8Event.indexOf(0xc3) + 1; // split inside multi-byte UTF-8 sequence

    const response = createStreamResponse([
      'event: progress\r\ndata: {"stage":"prep',
      'aring","iteration":0}\r\n\r\n',
      'data: {\n',
      'data: "stage": "rendering",\n',
      'data: "iteration": 1\n',
      'data: }\n\n',
      utf8Event.slice(0, splitIndex),
      utf8Event.slice(splitIndex)
    ]);

    const events: Record<string, unknown>[] = [];
    await readSseStream<Record<string, unknown>>(response, (event) => events.push(event));

    expect(events).toEqual([
      { stage: 'preparing', iteration: 0 },
      { stage: 'rendering', iteration: 1 },
      { stage: 'compiling', msg: 'Sênior — Ação' }
    ]);
  });

  it('ignores SSE comment lines, empty blocks, and empty data lines', async () => {
    const response = createStreamResponse([
      ': heartbeat\n\n',
      '\n\n',
      'data:   \n\n',
      ': comment before payload\ndata: {"ok":true}\n\n',
      'event: ping\n\n'
    ]);

    const events: { ok: boolean }[] = [];
    await readSseStream<{ ok: boolean }>(response, (event) => events.push(event));

    expect(events).toEqual([{ ok: true }]);
  });

  it('flushes residual SSE event at stream end without trailing double newline', async () => {
    const response = createStreamResponse(['data: {"step":1}\n\n', 'data: {"step":2}']);

    const events: { step: number }[] = [];
    await readSseStream<{ step: number }>(response, (event) => events.push(event));

    expect(events).toEqual([{ step: 1 }, { step: 2 }]);
  });
});
