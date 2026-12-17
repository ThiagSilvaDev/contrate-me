/** Long enough to find the passages after the scroll; matches `.review-flash` in app.css. */
const FLASH_MS = 3000;

let flashTimer: ReturnType<typeof setTimeout> | undefined;

function clearFlash() {
  clearTimeout(flashTimer);
  for (const target of document.querySelectorAll('.review-flash')) {
    target.classList.remove('review-flash');
  }
}

/**
 * Where a plan change shows in the preview. A change can point at a passage, a
 * whole record, a section (education, certifications), the languages line or the
 * order of the sections.
 */
export function previewSelector(itemId: string): string {
  if (itemId === 'sectionOrder') return '[data-preview-section]';
  // Only these two changes point at a section; "summary" is also a section key, but marks a passage.
  if (itemId === 'educations' || itemId === 'certifications') {
    return `[data-preview-section="${itemId}"]`;
  }
  const value = JSON.stringify(itemId);
  return `[data-preview-item=${value}], [data-preview-record=${value}]`;
}

/**
 * Scrolls the preview to the first of the items and flashes all of them.
 * Returns false when none of them is on the page (hidden or removed since).
 */
export function revealPreviewItems(root: HTMLElement, itemIds: readonly string[]): boolean {
  if (!itemIds.length) return false;
  // One query for all of them, so the result follows the order of the page.
  const targets = [...root.querySelectorAll<HTMLElement>(itemIds.map(previewSelector).join(', '))];
  const first = targets[0];
  if (!first) return false;

  // Scrolls only the preview: scrollIntoView would also move the sheet sliding in on phones.
  const viewport = first.closest<HTMLElement>('[data-slot="scroll-area-viewport"]');
  if (viewport) {
    const offset = first.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    viewport.scrollTo({
      top: viewport.scrollTop + offset - viewport.clientHeight / 4,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
  }

  // Also drops the marks of a previous click, and restarts the flash of a repeated one.
  clearFlash();
  void first.offsetWidth;
  for (const target of targets) target.classList.add('review-flash');
  flashTimer = setTimeout(clearFlash, FLASH_MS);
  return true;
}
