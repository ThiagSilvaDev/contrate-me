import { describe, expect, it } from 'vitest';
import {
  acceptSavedPlan,
  copyReviewPlan,
  sameReviewValue
} from '../features/applications/review/review-draft.js';
import { createEmptyTailoringPlan } from '../features/applications/review/review-metrics.js';

describe('review draft transitions', () => {
  it('accepts the canonical save while preserving edits made after submission', () => {
    const submitted = copyReviewPlan(createEmptyTailoringPlan());
    const current = copyReviewPlan(submitted);
    current.summary.finalText = 'Edited while saving';
    const canonical = copyReviewPlan(submitted);
    canonical.summary.finalText = 'Canonical result';

    const accepted = acceptSavedPlan(current, submitted, canonical);
    expect(accepted.plan.summary.finalText).toBe('Edited while saving');
    expect(accepted.baseline.summary.finalText).toBe('Canonical result');
    expect(sameReviewValue(accepted.plan, accepted.baseline)).toBe(false);
  });

  it('replaces an unchanged draft with the canonical response', () => {
    const submitted = copyReviewPlan(createEmptyTailoringPlan());
    const canonical = copyReviewPlan(submitted);
    canonical.summary.finalText = 'Canonical result';
    const accepted = acceptSavedPlan(copyReviewPlan(submitted), submitted, canonical);
    expect(accepted.plan.summary.finalText).toBe('Canonical result');
    expect(sameReviewValue(accepted.plan, accepted.baseline)).toBe(true);
  });
});
