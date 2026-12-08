import { confirmDialog, type ConfirmOptions } from './confirm.svelte.js';
import { router } from './router.svelte.js';

export interface UnsavedGuardBaseOptions {
  isDirty: () => boolean;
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
  const unregisterRouter = router.registerGuard(() => {
    if (!options.isDirty()) return true;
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
