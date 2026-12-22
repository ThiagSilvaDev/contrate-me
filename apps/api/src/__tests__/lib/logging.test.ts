import Fastify, { LogController } from 'fastify';
import { describe, expect, it } from 'vitest';
import { AiProviderError } from '../../lib/ai-errors.js';
import { describeError, logRequests, privateLogger } from '../../logging.js';

const SECRET = 'Maria Silva, maria@exemplo.com';

function capture() {
  const lines: string[] = [];
  return {
    stream: { write: (line: string) => void lines.push(line) },
    text: () => lines.join(''),
    entries: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>)
  };
}

describe('describeError', () => {
  it('says where an error happened without its message', () => {
    // The second line of the message imitates a stack line.
    const err = new TypeError(`${SECRET}\n    at Maria (/home/maria/cv.js:1:1)`);
    const described = describeError(err);
    expect(described.type).toBe('TypeError');
    expect(described.stack).toMatch(/^at .*logging\.test\.ts:\d+:\d+/);
    expect(JSON.stringify(described)).not.toMatch(/maria/i);
  });

  it('keeps codes, and drops codes and names that are sentences', () => {
    expect(describeError(Object.assign(new Error('x'), { code: 'P2002' })).code).toBe('P2002');
    const odd = Object.assign(new Error('x'), { code: SECRET, name: SECRET, meta: SECRET });
    expect(describeError(odd)).toEqual({ type: 'Error', stack: expect.any(String) });
  });

  it('tells what an AI provider refused, through its cause too', () => {
    const err = new AiProviderError('auth', 401, new Error(SECRET));
    const described = describeError(err);
    expect(described).toMatchObject({ kind: 'auth', status: 401, cause: { type: 'Error' } });
    expect(JSON.stringify(described)).not.toContain('Maria');
  });

  it('withholds a thrown text', () => {
    expect(describeError(SECRET)).toEqual({ type: 'Non-error (string)' });
  });
});

describe('privateLogger', () => {
  it('replaces the message a line would take from its error', () => {
    const log = capture();
    const app = Fastify({ logger: privateLogger(log.stream) });
    const err = new Error(SECRET);
    app.log.error(err);
    app.log.warn({ err });
    app.log.warn({ err }, err.message);
    app.log.error({ err }, 'Chat step failed');
    expect(log.text()).not.toContain('Maria');
    expect(log.entries().map(({ level, msg }) => [level, msg])).toEqual([
      ['error', 'Unexpected error'],
      ['warn', 'Unexpected error'],
      ['warn', 'Unexpected error'],
      ['error', 'Chat step failed']
    ]);
  });

  it('logs the route of a request, never its address', async () => {
    const log = capture();
    const app = Fastify({
      logger: privateLogger(log.stream),
      logController: new LogController({ disableRequestLogging: true })
    });
    logRequests(app);
    app.get('/items/:id', async (request) => {
      request.log.info({ req: request }, 'Handling');
      return {};
    });
    app.get('/api/health', async (request, reply) =>
      reply.code((request.query as { down?: string }).down ? 503 : 200).send({})
    );
    await app.inject(`/items/maria?code=maria`);
    await app.inject('/maria');
    await app.inject('/api/health');
    await app.inject('/api/health?down=1');
    await app.close();
    expect(log.text()).not.toMatch(/maria/i);
    const finished = log.entries().filter(({ msg }) => msg === 'Request completed');
    expect(finished).toMatchObject([
      { method: 'GET', route: '/items/:id', status: 200, ms: expect.any(Number) },
      { route: 'unknown', status: 404 },
      { route: '/api/health', status: 503 }
    ]);
  });
});
