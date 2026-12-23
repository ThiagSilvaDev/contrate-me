import { describe, expect, it } from 'vitest';
import type { EvidenceQuestion } from '@contrate-me/shared';
import {
  candidateAnswers,
  candidateAnswersField,
  groundAnswers,
  withAnswerEvidence
} from '../../services/ai/candidate-answers.js';
import { projectProfile } from '../../services/ai/evidence-guard.js';
import { profileWithProject } from './ai-fixtures.js';

const question = (id: string, fields: Partial<EvidenceQuestion> = {}): EvidenceQuestion => ({
  id,
  question: `Pergunta ${id}?`,
  why: '',
  answer: '',
  ...fields
});

describe('groundAnswers', () => {
  const message = 'Usei Docker no deploy, por 2 anos.';
  const ground = (...answers: string[]) =>
    groundAnswers(
      answers.map((answer) => ({ questionId: 'q', answer })),
      message
    );

  it('keeps an answer the user wrote, whatever its case and punctuation', () => {
    expect(ground('usei docker no deploy')).toEqual([
      { questionId: 'q', answer: 'usei docker no deploy' }
    ]);
    expect(ground('Deploy; por 2 anos!')).toEqual([
      { questionId: 'q', answer: 'Deploy; por 2 anos!' }
    ]);
  });

  it.each([
    ['a claim the model added', 'Usei Docker e Kubernetes no deploy'],
    ['a paraphrase', 'Trabalhei com contêineres'],
    ['part of a word', 'Dock'],
    ['punctuation alone', '...']
  ])('replaces %s with what the user wrote', (_name, answer) => {
    expect(ground(answer)).toEqual([{ questionId: 'q', answer: message }]);
  });

  it('keeps the last answer of a question the model corrected', () => {
    expect(ground('por 2 anos', 'Usei Docker')).toEqual([
      { questionId: 'q', answer: 'Usei Docker' }
    ]);
  });
});

describe('candidateAnswers', () => {
  it('lists answered questions, and the answers of this turn over the stored ones', () => {
    const answers = candidateAnswers(
      [
        question('stored', { answer: ' Sim, na Acme. ', recordId: 'exp-1' }),
        question('changed', { answer: 'Antiga' }),
        question('open')
      ],
      [
        { questionId: 'changed', answer: 'Nova' },
        { questionId: 'stored', answer: '   ' }
      ]
    );
    expect(answers).toEqual([
      { id: 'stored', recordId: 'exp-1', question: 'Pergunta stored?', answer: 'Sim, na Acme.' },
      { id: 'changed', question: 'Pergunta changed?', answer: 'Nova' }
    ]);
  });

  it('adds nothing to the request without answers', () => {
    expect(candidateAnswersField(candidateAnswers([question('open')]))).toEqual({});
  });
});

describe('withAnswerEvidence', () => {
  const profile = projectProfile(profileWithProject);
  const answer = (id: string, recordId?: string) => ({
    id,
    recordId,
    question: 'Pergunta?',
    answer: `Resposta ${id}.`
  });

  it('lets only the record an answer is about cite it', () => {
    const { profile: extended, general } = withAnswerEvidence(profile, [
      answer('about-experience', 'exp-1'),
      answer('about-project', 'proj-1')
    ]);
    expect(general).toEqual([]);
    expect(extended.experiences[0]!.bullets.at(-1)).toEqual({
      id: 'about-experience',
      content: 'Resposta about-experience.'
    });
    expect(extended.projects[0]!.bullets.at(-1)).toEqual({
      id: 'about-project',
      content: 'Resposta about-project.'
    });
    expect(extended.experiences[0]!.bullets).toHaveLength(2);
    // The profile itself never gains an answer: that takes an explicit action.
    expect(profile.experiences[0]!.bullets).toHaveLength(1);
  });

  it('keeps the others apart, also when their record left the profile', () => {
    const { profile: same, general } = withAnswerEvidence(profile, [
      answer('about-nothing'),
      answer('about-deleted', 'exp-deleted')
    ]);
    expect(general).toEqual([
      { id: 'about-nothing', text: 'Resposta about-nothing.' },
      { id: 'about-deleted', text: 'Resposta about-deleted.' }
    ]);
    expect(same).toEqual(profile);
  });
});
