import { describe, expect, it } from 'vitest';
import { mapWithLimit } from '../../lib/map-limit.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe('mapWithLimit', () => {
  it('keeps the input order with at most `limit` calls in flight', async () => {
    let running = 0;
    let peak = 0;
    const result = await mapWithLimit([5, 1, 4, 2, 3], 2, async (value) => {
      running++;
      peak = Math.max(peak, running);
      await tick();
      running--;
      return value * 10;
    });
    expect(result).toEqual([50, 10, 40, 20, 30]);
    expect(peak).toBe(2);
  });

  it('starts no new call after one rejects, and rejects with it', async () => {
    const started: number[] = [];
    const run = mapWithLimit([1, 2, 3, 4], 1, async (value) => {
      started.push(value);
      if (value === 2) throw new Error('stop');
      return value;
    });
    await expect(run).rejects.toThrow('stop');
    expect(started).toEqual([1, 2]);
  });

  it('maps an empty list', async () => {
    await expect(mapWithLimit([], 3, async (value) => value)).resolves.toEqual([]);
  });
});
