import { describe, expect, it } from 'vitest';
import { buildReview } from '../../../features/profile/import/state/import-review.js';
import { buildReviewPage } from '../../../features/profile/import/state/review-page.js';
import { buildDraft, buildFilledProfile, buildProfile } from './import-fixtures.js';

describe('the page of a review', () => {
  it('shows a new person everything the review keeps', () => {
    const profile = buildProfile();
    const review = buildReview(buildDraft(), profile);
    const page = buildReviewPage(review, profile);
    expect(page.basics.fullName).toBe('Bruno Lima Castro');
    expect(page.experiences).toEqual([
      expect.objectContaining({
        id: review.experiences[0]!.key,
        company: 'Acme Tech',
        bullets: ['Reduziu o tempo de resposta em 40%.', 'Aumentou as vendas em 87%.']
      })
    ]);
    expect(page.skillCategories[0]!.skills).toEqual(['Node.js', 'Python']);
    expect(page.languages[0]!.name).toBe('Inglês');
  });

  it('leaves out what is unchecked', () => {
    const profile = buildProfile();
    const review = buildReview(buildDraft(), profile);
    review.experiences[0]!.included = false;
    expect(buildReviewPage(review, profile).experiences).toEqual([]);
  });

  it('adds to what the profile has without repeating it or changing the profile', () => {
    const profile = buildFilledProfile();
    const before = structuredClone(profile);
    const review = buildReview(buildDraft(), profile);
    review.experiences[0]!.included = true;
    const page = buildReviewPage(review, profile);
    expect(page.basics.fullName).toBe('Bruno Castro');
    expect(page.experiences).toHaveLength(1);
    expect(page.experiences[0]).toMatchObject({
      id: review.experiences[0]!.key,
      company: 'ACME TECH',
      bullets: ['Reduziu o tempo de resposta em 40%', 'Aumentou as vendas em 87%.']
    });
    expect(page.languages).toHaveLength(1);
    expect(profile).toEqual(before);
  });
});
