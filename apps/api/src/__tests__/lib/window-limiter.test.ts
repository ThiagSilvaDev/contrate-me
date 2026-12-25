import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WindowLimiter } from '../../lib/window-limiter.js';

const MINUTE = 60_000;

describe('WindowLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('refuses what passes the limit of one key, without affecting another', () => {
    const limiter = new WindowLimiter(2, MINUTE);
    expect([limiter.take('a'), limiter.take('a'), limiter.take('a')]).toEqual([true, true, false]);
    expect(limiter.take('b')).toBe(true);
  });

  it('starts over when the window that began with the first use ends', () => {
    const limiter = new WindowLimiter(1, MINUTE);
    limiter.take('a');
    vi.advanceTimersByTime(MINUTE / 2);
    limiter.take('b');
    expect(limiter.take('a')).toBe(false);

    // Refused uses do not make the window longer, and the one of `b` still runs.
    vi.advanceTimersByTime(MINUTE / 2);
    expect(limiter.take('b')).toBe(false);
    expect(limiter.take('a')).toBe(true);
  });
});
