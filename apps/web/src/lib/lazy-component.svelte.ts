/**
 * A component loaded on first use through a dynamic `import()`, so it lands in its
 * own chunk. `load()` is idempotent; `component` stays null until the chunk arrives
 * and `failed` turns true when it could not be fetched (retry with `load()`).
 */
export class LazyComponent<T> {
  component = $state.raw<T | null>(null);
  failed = $state(false);
  #pending: Promise<void> | null = null;

  constructor(private readonly importer: () => Promise<{ default: T }>) {}

  load(): Promise<void> {
    if (this.component) return Promise.resolve();
    this.failed = false;
    this.#pending ??= this.importer().then(
      (module) => {
        this.component = module.default;
      },
      (err: unknown) => {
        console.error('[lazy] Could not load a page chunk', err);
        this.failed = true;
        this.#pending = null;
      }
    );
    return this.#pending;
  }
}
