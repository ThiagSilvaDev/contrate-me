import { describe, expect, it } from 'vitest';
import { buildPdfPreviewUrl } from '../../lib/pdf-preview.js';

const PREVIEW_HASH = 'navpanes=0&pagemode=none&view=FitH';

describe('buildPdfPreviewUrl', () => {
  it('appends the viewer options that hide the side panes and fit the width', () => {
    expect(buildPdfPreviewUrl('/api/applications/a1/pdf')).toBe(
      `/api/applications/a1/pdf#${PREVIEW_HASH}`
    );
  });

  it('keeps the query string so cache-busting parameters still apply', () => {
    expect(buildPdfPreviewUrl('/api/applications/a1/pdf?v=3')).toBe(
      `/api/applications/a1/pdf?v=3#${PREVIEW_HASH}`
    );
  });

  it('replaces an existing fragment instead of adding a second one', () => {
    const url = buildPdfPreviewUrl('/files/cv.pdf#page=2&zoom=50');
    expect(url).toBe(`/files/cv.pdf#${PREVIEW_HASH}`);
    expect(url.split('#')).toHaveLength(2);
  });

  it('works with absolute URLs and is idempotent', () => {
    const once = buildPdfPreviewUrl('http://127.0.0.1:5173/api/x.pdf');
    expect(once).toBe(`http://127.0.0.1:5173/api/x.pdf#${PREVIEW_HASH}`);
    expect(buildPdfPreviewUrl(once)).toBe(once);
  });
});
