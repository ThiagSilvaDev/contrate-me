/** Operations of one key that are running, and the ones waiting for a place. */
interface Lane {
  running: number;
  waiting: Array<() => void>;
}

/**
 * Runs at most `limit` async operations per key at a time, while different keys do not
 * affect each other. The others wait their turn in call order, or until their signal aborts.
 */
export class KeyedLimiter<K = string> {
  private readonly lanes = new Map<K, Lane>();

  constructor(private readonly limit: number) {}

  async run<T>(key: K, operation: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    await this.enter(key, signal);
    try {
      return await operation();
    } finally {
      this.leave(key);
    }
  }

  private async enter(key: K, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    const lane = this.lanes.get(key) ?? { running: 0, waiting: [] };
    this.lanes.set(key, lane);
    if (lane.running < this.limit) {
      lane.running += 1;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const start = () => {
        signal?.removeEventListener('abort', giveUp);
        resolve();
      };
      const giveUp = () => {
        lane.waiting.splice(lane.waiting.indexOf(start), 1);
        reject(signal!.reason);
      };
      lane.waiting.push(start);
      signal?.addEventListener('abort', giveUp, { once: true });
    });
  }

  private leave(key: K): void {
    const lane = this.lanes.get(key)!;
    const next = lane.waiting.shift();
    // The place passes straight to the next in line, so a newcomer cannot take it.
    if (next) return next();
    lane.running -= 1;
    if (lane.running === 0) this.lanes.delete(key);
  }
}
