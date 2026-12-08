import { describe, expect, it } from 'vitest';
import { createEmptyTailoringPlan } from '../features/applications/review/review-metrics.js';
import { workspaceState } from '../features/applications/workspace-state.js';

const application = {
  hasDocx: true,
  hasPdf: true,
  docxMatchesPlan: true,
  pdfMatchesPlan: true,
  tailoringPlan: createEmptyTailoringPlan()
};
const options = { reviewDirty: false, outputOpened: false, busy: false };

describe('application workspace state', () => {
  it('allows the current Word file when PDF export was unavailable', () => {
    expect(
      workspaceState({ ...application, hasPdf: false, pdfMatchesPlan: false }, options)
    ).toMatchObject({
      canOpenOutput: true,
      outputCurrent: true,
      warning: null
    });
  });

  it('makes unsaved review edits stale and blocks regeneration', () => {
    expect(workspaceState(application, { ...options, reviewDirty: true })).toMatchObject({
      reviewCurrent: false,
      outputCurrent: false,
      canRegenerate: false,
      warning: 'review-draft'
    });
  });

  it('flags files from a saved older revision', () => {
    expect(workspaceState({ ...application, docxMatchesPlan: false }, options)).toMatchObject({
      reviewCurrent: false,
      outputCurrent: false,
      canRegenerate: true,
      warning: 'review-stale'
    });
  });

  it('allows opening an older downloadable PDF without provenance', () => {
    expect(
      workspaceState({ ...application, hasDocx: false, pdfMatchesPlan: null }, options)
    ).toMatchObject({
      canOpenOutput: true,
      outputCurrent: false,
      warning: 'unknown'
    });
  });
});
