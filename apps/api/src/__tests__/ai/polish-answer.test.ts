import { describe, expect, it } from 'vitest';
import type { EvidenceQuestion, FitAssessment } from '@contrate-me/shared';
import {
  completion,
  FLASH,
  mockJobAnalysis,
  mockService,
  profileWithProject
} from './ai-fixtures.js';

const question: EvidenceQuestion = {
  id: 'question-1',
  requirementId: 'requirement-1',
  recordId: 'exp-1',
  question: 'Quantos usuários a API atendia?',
  why: 'Escala.',
  answer: ''
};

const fit: FitAssessment = {
  matchScore: 0,
  strategySummary: '',
  assessedAt: '',
  requirements: [
    {
      id: 'requirement-1',
      text: 'APIs de alta escala',
      priority: 'required',
      status: 'partial',
      evidenceIds: ['b-1'],
      focus: 'normal',
      note: 'Uma nota interna.'
    }
  ]
};

const bullet = (text: string) => completion({ kind: 'bullet', text, recordId: 'exp-1' });

describe('Polishing an answer into a suggestion', () => {
  const polish = (
    { service }: ReturnType<typeof mockService>,
    answer: string,
    diagnosis: FitAssessment | null = fit
  ) =>
    service.polishEvidenceAnswer(
      profileWithProject,
      mockJobAnalysis,
      question,
      answer,
      diagnosis,
      FLASH
    );

  it('asks for another text when it has numbers the user did not give', async () => {
    const model = mockService(
      bullet('Atendeu 5.000 usuários com 99% de disponibilidade.'),
      bullet('Atendeu 5.000 usuários.')
    );
    const suggestion = await polish(model, 'Uns 5.000 usuários.');
    expect(suggestion).toMatchObject({
      kind: 'bullet',
      text: 'Atendeu 5.000 usuários.',
      recordId: 'exp-1'
    });
    expect(model.create).toHaveBeenCalledTimes(2);
    const [{ messages }] = model.create.mock.calls[1] as [{ messages: { content: string }[] }];
    // Only the invented figure is named, not the one from the answer.
    expect(messages.at(-1)!.content).toContain('99%');
    expect(messages.at(-1)!.content).not.toContain('5.000');
  });

  it('accepts at once numbers from the answer, or from the record it is about', async () => {
    const model = mockService(bullet('Backend Dev na Fintech X: 300 clientes.'));
    await polish(model, '300 clientes');
    expect(model.create).toHaveBeenCalledTimes(1);
  });

  it('tells the model which requirement the question is about, without internal notes', async () => {
    const model = mockService(bullet('Texto.'), bullet('Texto.'));
    await polish(model, 'Sim.');
    await polish(model, 'Sim.', null);
    const [withFit, withoutFit] = model.create.mock.calls.map(([{ messages }]) =>
      JSON.parse(messages[1].content)
    );
    expect(withFit.requirement).toEqual({
      text: 'APIs de alta escala',
      priority: 'required',
      status: 'partial'
    });
    expect(withoutFit).not.toHaveProperty('requirement');
    expect(withFit.records.map(({ label }: { label: string }) => label)).toEqual([
      'Backend Dev · Fintech X',
      'PulseMetrics · Autora'
    ]);
  });
});
