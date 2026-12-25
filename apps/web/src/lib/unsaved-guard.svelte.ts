import { confirmDialog, type ConfirmOptions } from './confirm.svelte.js';
import { router, type RouteMatch } from './router.svelte.js';

export interface UnsavedGuardBaseOptions {
  /** Whether there is something to lose, going `to` a place or closing the tab. */
  isDirty: (to?: RouteMatch) => boolean;
}

export interface UnsavedGuardConfirmOptions extends UnsavedGuardBaseOptions {
  confirm: () => ConfirmOptions;
  onLeave?: never;
}

export interface UnsavedGuardCustomOptions extends UnsavedGuardBaseOptions {
  onLeave: () => boolean | Promise<boolean>;
  confirm?: never;
}

export type UnsavedGuardOptions = UnsavedGuardConfirmOptions | UnsavedGuardCustomOptions;

export function registerUnsavedGuard(options: UnsavedGuardOptions): () => void {
  const unregisterRouter = router.registerGuard(({ to }) => {
    if (!options.isDirty(to)) return true;
    if (options.onLeave) {
      return options.onLeave();
    }
    return confirmDialog.ask(options.confirm());
  });

  const handleBeforeUnload = (event: BeforeUnloadEvent) => {
    if (!options.isDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  };

  window.addEventListener('beforeunload', handleBeforeUnload);

  return () => {
    unregisterRouter();
    window.removeEventListener('beforeunload', handleBeforeUnload);
  };
}
