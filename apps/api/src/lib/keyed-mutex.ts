/**
 * Serializes async operations that share a key, while different keys run in
 * parallel. Operations on one key run in call order, and a failure never blocks
 * the next one.
 */
export class KeyedMutex<K = string> {
  private readonly tails = new Map<K, Promise<void>>();

  async run<T>(key: K, operation: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.tails.set(key, current);
    await previous;
    try {
      return await operation();
    } finally {
      // The last waiter on a key removes it, so the map does not grow without bound.
      if (this.tails.get(key) === current) this.tails.delete(key);
      release();
    }
  }

  /** Whether an operation on the key is running or waiting. */
  isLocked(key: K): boolean {
    return this.tails.has(key);
  }
}
