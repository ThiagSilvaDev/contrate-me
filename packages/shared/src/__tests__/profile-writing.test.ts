import { describe, expect, it } from 'vitest';
import {
  BulletSuggestionsSchema,
  ImproveBulletsInputSchema,
  MAX_BULLET_CONTENT_LENGTH,
  MAX_WRITING_ANSWERS,
  MAX_WRITING_ANSWER_LENGTH,
  MAX_WRITING_BULLETS,
  MAX_WRITING_NOTES_LENGTH,
  MAX_WRITING_QUESTIONS,
  NOTHING_TO_IMPROVE_MESSAGE
} from '../index.js';

const accepts = (input: unknown) => ImproveBulletsInputSchema.safeParse(input).success;
const bullets = (count: number, content = 'Cuidou da agenda.') =>
  Array.from({ length: count }, (_, index) => ({ key: `b${index}`, content }));
const withBullets = (list: unknown[]) => ({ record: { kind: 'experience', bullets: list } });
const answers = (count: number, answer = 'Sim.') =>
  Array.from({ length: count }, (_, index) => ({ question: `Pergunta ${index}?`, answer }));

describe('ImproveBulletsInputSchema', () => {
  it('takes a draft that is not finished, since it may not be saved yet', () => {
    expect(
      ImproveBulletsInputSchema.parse({ record: { kind: 'project' }, notes: '  Fiz um site.  ' })
    ).toEqual({
      record: {
        kind: 'project',
        name: '',
        roleOrContext: '',
        techStack: [],
        startDate: '',
        endDate: '',
        isCurrent: false,
        bullets: []
      },
      notes: 'Fiz um site.',
      answers: []
    });
  });

  it('asks for a few words when there is nothing to work from', () => {
    for (const notes of [undefined, '   ']) {
      const result = ImproveBulletsInputSchema.safeParse({ record: { kind: 'project' }, notes });
      expect(result.error?.issues.map(({ message }) => message)).toEqual([
        NOTHING_TO_IMPROVE_MESSAGE
      ]);
    }
    expect(accepts(withBullets(bullets(1)))).toBe(true);
    expect(accepts({ record: { kind: 'project' }, answers: answers(1) })).toBe(true);
  });

  it('limits what one request may carry', () => {
    const notes = (length: number) => ({ record: { kind: 'project' }, notes: 'a'.repeat(length) });
    expect(accepts(notes(MAX_WRITING_NOTES_LENGTH))).toBe(true);
    expect(accepts(notes(MAX_WRITING_NOTES_LENGTH + 1))).toBe(false);

    expect(accepts(withBullets(bullets(MAX_WRITING_BULLETS)))).toBe(true);
    expect(accepts(withBullets(bullets(MAX_WRITING_BULLETS + 1)))).toBe(false);
    expect(accepts(withBullets(bullets(1, 'a'.repeat(MAX_BULLET_CONTENT_LENGTH + 1))))).toBe(false);

    const answered = (list: unknown[]) => ({ record: { kind: 'project' }, answers: list });
    expect(accepts(answered(answers(MAX_WRITING_ANSWERS)))).toBe(true);
    expect(accepts(answered(answers(MAX_WRITING_ANSWERS + 1)))).toBe(false);
    expect(accepts(answered(answers(1, 'a'.repeat(MAX_WRITING_ANSWER_LENGTH + 1))))).toBe(false);
  });

  it('needs one key per bullet, so each answer has one place to go', () => {
    const [bullet] = bullets(1);
    expect(accepts(withBullets([bullet, bullet]))).toBe(false);
  });

  it('drops links and location, which the AI has no use for', () => {
    const { record } = ImproveBulletsInputSchema.parse({
      record: { kind: 'project', url: 'https://a.example', location: 'Recife', name: 'Loja' },
      notes: 'Fiz a loja.'
    });
    expect(record).not.toHaveProperty('url');
    expect(record).not.toHaveProperty('location');
  });
});

describe('BulletSuggestionsSchema', () => {
  it('holds a few questions at most', () => {
    const questions = (count: number) => ({
      suggestions: [],
      questions: Array.from({ length: count }, () => ({ question: 'Quem usava?', why: '' }))
    });
    expect(BulletSuggestionsSchema.safeParse(questions(MAX_WRITING_QUESTIONS)).success).toBe(true);
    expect(BulletSuggestionsSchema.safeParse(questions(MAX_WRITING_QUESTIONS + 1)).success).toBe(
      false
    );
  });
});
