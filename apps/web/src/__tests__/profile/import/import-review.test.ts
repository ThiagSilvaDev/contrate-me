import { describe, expect, it } from 'vitest';
import {
  buildImportInput,
  buildReview,
  countNewBullets,
  countToSave,
  findReviewErrors,
  isInProfile
} from '../../../features/profile/import/state/import-review.js';
import { itemTitle } from '../../../features/profile/import/review/review-sections.js';
import { buildDraft, buildFilledProfile, buildProfile } from './import-fixtures.js';

describe('the review of an import', () => {
  it('keeps everything for an empty profile', () => {
    const profile = buildProfile();
    const review = buildReview(buildDraft(), profile);
    expect(review.basics.map(({ field, included }) => [field, included])).toEqual([
      ['fullName', true],
      ['headline', true],
      ['email', true]
    ]);
    // Three contacts, one job, one group of skills and one language.
    expect(countToSave(review, profile)).toBe(6);
    expect(findReviewErrors(review, profile)).toEqual({});
    expect(buildImportInput(review, profile)).toMatchObject({
      basics: { fullName: 'Bruno Lima Castro' },
      replaceBasics: [],
      experiences: [{ company: 'Acme Tech', isCurrent: true, endDate: '' }],
      skillCategories: [{ name: 'Backend', skills: ['Node.js', 'Python'] }]
    });
  });

  it('leaves out what the profile already has', () => {
    const profile = buildFilledProfile();
    const review = buildReview(buildDraft(), profile);
    expect(review.basics.map(({ field, included, current }) => [field, included, current])).toEqual(
      [
        ['fullName', false, 'Bruno Castro'],
        ['headline', true, '']
      ]
    );
    expect(review.experiences[0]!.included).toBe(false);
    expect(review.languages[0]!.included).toBe(false);
    expect(review.skillCategories[0]!.skills).toEqual(['Python']);
    expect(review.knownSkills).toEqual(['Node.js']);
    expect(buildImportInput(review, profile)).toMatchObject({
      basics: { headline: 'Engenheiro de Software' },
      experiences: [],
      languages: []
    });
  });

  it('adds only new bullets to a job the profile has, and never repeats a language', () => {
    const profile = buildFilledProfile();
    const review = buildReview(buildDraft(), profile);
    review.experiences[0]!.included = true;
    review.languages[0]!.included = true;
    review.basics[0]!.included = true;
    expect(countNewBullets('experiences', review.experiences[0]!, profile)).toBe(1);
    const input = buildImportInput(review, profile);
    expect(input.experiences).toHaveLength(1);
    expect(input.languages).toEqual([]);
    expect(input.replaceBasics).toEqual(['fullName']);

    // Under another name it is another item.
    review.languages[0]!.name = 'Alemão';
    expect(isInProfile('languages', review.languages[0]!, profile)).toBe(false);
    expect(buildImportInput(review, profile).languages).toHaveLength(1);
  });

  it('points each problem to its field, only for what is kept', () => {
    const profile = buildProfile();
    const review = buildReview(
      buildDraft({
        projects: [
          {
            name: '',
            roleOrContext: '',
            url: '',
            repoUrl: '',
            techStack: ['a'.repeat(61)],
            startDate: '',
            endDate: '',
            isCurrent: false,
            bullets: [
              { content: ' ', unverified: [], elsewhere: [] },
              { content: 'a'.repeat(801), unverified: [], elsewhere: [] }
            ],
            unverified: []
          }
        ],
        languages: [{ name: 'Inglês', proficiency: '', unverified: [] }]
      }),
      profile
    );
    review.experiences[0]!.startDate = '';
    review.basics[0]!.value = 'a'.repeat(161);
    expect(findReviewErrors(review, profile)).toEqual({
      'basics-fullName.value': 'Use até 160 caracteres.',
      'experiences-0.startDate': expect.stringContaining('Informe quando começou'),
      'projects-0.name': 'Informe o nome do projeto.',
      'projects-0.techStackText': 'Cada item pode ter até 60 caracteres.',
      'projects-0.bullets.1': 'Use até 800 caracteres.',
      'languages-0.proficiency': expect.stringContaining('Informe o nível')
    });
    review.projects[0]!.included = false;
    review.languages[0]!.included = false;
    review.experiences[0]!.included = false;
    review.basics[0]!.included = false;
    expect(findReviewErrors(review, profile)).toEqual({});
  });

  it('includes a skill typed and not added', () => {
    const profile = buildProfile();
    const review = buildReview(buildDraft(), profile);
    review.skillCategories[0]!.skillDraft = 'Redis, Kafka';
    expect(buildImportInput(review, profile).skillCategories[0]!.skills).toEqual([
      'Node.js',
      'Python',
      'Redis',
      'Kafka'
    ]);
  });

  it('always has a name for an item', () => {
    const { experiences } = buildReview(buildDraft(), buildProfile());
    expect(itemTitle('experiences', experiences[0]!)).toBe('Engenheiro de Software · Acme Tech');
    expect(itemTitle('experiences', { ...experiences[0]!, role: '', company: ' ' })).toBe(
      'Experiência sem nome'
    );
  });
});
