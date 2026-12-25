interface Window {
  startedAt: number;
  uses: number;
}

/**
 * Allows `max` uses of a key in each window of time, which starts with the first one. The
 * counts live in memory, because the API is a single process; a restart clears them.
 */
export class WindowLimiter {
  /** In the order they started, so the ones that ended come first. */
  private readonly windows = new Map<string, Window>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number
  ) {}

  /** Counts one use and says whether it is within the limit. */
  take(key: string): boolean {
    const now = Date.now();
    for (const [name, { startedAt }] of this.windows) {
      if (now - startedAt < this.windowMs) break;
      this.windows.delete(name);
    }
    const window = this.windows.get(key) ?? { startedAt: now, uses: 0 };
    window.uses += 1;
    this.windows.set(key, window);
    return window.uses <= this.max;
  }
}
