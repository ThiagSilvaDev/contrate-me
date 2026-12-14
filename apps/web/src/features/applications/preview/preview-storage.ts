export const PREVIEW_HIDDEN_STORAGE_KEY = 'contrate-me:workspace-preview-hidden';

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'setItem'>;

function defaultStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readPreviewHidden(storage?: StorageReader | null): boolean {
  const target = storage === undefined ? defaultStorage() : storage;
  if (!target) return false;
  try {
    return target.getItem(PREVIEW_HIDDEN_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writePreviewHidden(hidden: boolean, storage?: StorageWriter | null): void {
  const target = storage === undefined ? defaultStorage() : storage;
  if (!target) return;
  try {
    target.setItem(PREVIEW_HIDDEN_STORAGE_KEY, hidden ? 'true' : 'false');
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}
