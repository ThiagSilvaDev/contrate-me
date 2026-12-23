import { describe, expect, it } from 'vitest';
import { KeyedLimiter } from '../../lib/keyed-limiter.js';

/** An operation the test ends when it wants, and the order in which operations started. */
function tracker() {
  const started: string[] = [];
  const ends = new Map<string, { resolve: () => void; reject: (err: Error) => void }>();
  const operation = (name: string) => () => {
    started.push(name);
    return new Promise<void>((resolve, reject) => ends.set(name, { resolve, reject }));
  };
  return { started, ends, operation };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('KeyedLimiter', () => {
  it('runs up to the limit per key and starts the others in order', async () => {
    const limiter = new KeyedLimiter(2);
    const { started, ends, operation } = tracker();
    const runs = ['a1', 'a2', 'a3', 'a4'].map((name) => limiter.run('a', operation(name)));
    const other = limiter.run('b', operation('b1'));
    await settle();
    expect(started).toEqual(['a1', 'a2', 'b1']);

    ends.get('a2')!.resolve();
    await settle();
    expect(started).toEqual(['a1', 'a2', 'b1', 'a3']);

    // A failure frees the place too.
    ends.get('a1')!.reject(new Error('falhou'));
    await expect(runs[0]).rejects.toThrow('falhou');
    await settle();
    expect(started.at(-1)).toBe('a4');

    for (const name of ['a3', 'a4', 'b1']) ends.get(name)!.resolve();
    await Promise.all([...runs.slice(1), other]);
  });

  it('gives up waiting when the signal aborts, without losing the place of another', async () => {
    const limiter = new KeyedLimiter(1);
    const { started, ends, operation } = tracker();
    const controller = new AbortController();
    const first = limiter.run('a', operation('first'));
    const stopped = limiter.run('a', operation('stopped'), controller.signal);
    const last = limiter.run('a', operation('last'));
    await settle();
    controller.abort(new Error('parado'));
    await expect(stopped).rejects.toThrow('parado');
    await expect(limiter.run('a', operation('late'), controller.signal)).rejects.toThrow('parado');

    ends.get('first')!.resolve();
    await settle();
    expect(started).toEqual(['first', 'last']);
    ends.get('last')!.resolve();
    await Promise.all([first, last]);
  });
});
