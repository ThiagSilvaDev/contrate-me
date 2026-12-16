const STORAGE_KEY = 'contrate-me:preview-hint-dismissed';

/** Whether the "click a passage" hint was closed before. Without storage it shows again. */
export function previewHintDismissed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissPreviewHint(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Private windows may refuse storage; the hint only comes back next time.
  }
}
