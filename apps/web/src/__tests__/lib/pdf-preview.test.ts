import { describe, expect, it } from 'vitest';
import { buildPdfPreviewUrl } from '../../lib/pdf-preview.js';

const PREVIEW_HASH = 'navpanes=0&pagemode=none&view=FitH';

describe('buildPdfPreviewUrl', () => {
  it('appends the viewer options that hide the side panes and fit the width', () => {
    expect(buildPdfPreviewUrl('/api/applications/a1/pdf')).toBe(
      `/api/applications/a1/pdf#${PREVIEW_HASH}`
    );
  });

  it('replaces an existing fragment instead of adding a second one', () => {
    const url = buildPdfPreviewUrl('/files/cv.pdf#page=2&zoom=50');
    expect(url).toBe(`/files/cv.pdf#${PREVIEW_HASH}`);
    expect(url.split('#')).toHaveLength(2);
  });
});
