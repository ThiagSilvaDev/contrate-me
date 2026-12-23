import { EventEmitter } from 'node:events';
import type { FastifyReply } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openSseStream } from '../../lib/sse.js';

describe('SSE heartbeat', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function open() {
    const raw = Object.assign(new EventEmitter(), {
      writeHead: vi.fn(),
      write: vi.fn(),
      end: vi.fn(),
      writableEnded: false,
      destroyed: false
    });
    const stream = openSseStream({
      hijack: vi.fn(),
      getHeaders: () => ({}),
      raw
    } as unknown as FastifyReply);
    return { raw, stream };
  }

  it('pings while the stream is open', () => {
    const { raw, stream } = open();
    vi.advanceTimersByTime(30_000);
    expect(raw.write.mock.calls).toEqual([[': ping\n\n'], [': ping\n\n']]);
    stream.close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops when the client goes away', () => {
    open().raw.emit('close');
    expect(vi.getTimerCount()).toBe(0);
  });
});
