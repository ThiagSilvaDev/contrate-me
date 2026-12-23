import { describe, expect, it } from 'vitest';
import { projectProfile } from '../../services/ai/evidence-guard.js';
import {
  evaluateFit,
  splitJobConditions,
  type JobRequirement,
  type RawRequirementAssessment
} from '../../services/ai/requirement-scoring.js';
import { mockProfile } from './ai-fixtures.js';

describe('splitJobConditions', () => {
  const isCondition = (text: string) => splitJobConditions([{ text }]).conditions.length === 1;

  it.each([
    'Disponibilidade de horário',
    'Carga horária de 40h',
    'Jornada de 44 horas semanais',
    'Turno noturno',
    'Informar pretensão salarial',
    'Salário: R$ 5.000',
    'Remoto',
    'Modelo híbrido',
    'Regime presencial',
    'Hybrid work'
  ])('takes %j as a condition of the job, which no résumé can prove', (text) => {
    expect(isCondition(text)).toBe(true);
  });

  it.each([
    'Sistemas embarcados de tempo real',
    'Experiência com folha de pagamento e salários',
    'Conhecimento da jornada do cliente',
    'Gestão de equipes remotas'
  ])('keeps %j as a requirement', (text) => {
    expect(isCondition(text)).toBe(false);
  });

  it('keeps the minimum years of a requirement and drops blank ones', () => {
    expect(
      splitJobConditions([{ text: ' Python ', minYears: 3 }, { text: '  ' }, { text: 'Remoto' }])
    ).toEqual({ requirements: [{ text: 'Python', minYears: 3 }], conditions: ['Remoto'] });
  });
});

describe('evaluateFit', () => {
  const profile = projectProfile(mockProfile);
  /** Evidence of each kind in the profile. */
  const PROOF = 'b-1';
  const DECLARED = 'sk-1';

  const requirement = (
    id: string,
    priority: JobRequirement['priority'] = 'required',
    minYears?: number
  ): JobRequirement => ({ id, text: id, priority, ...(minYears ? { minYears } : {}) });

  const assess = (
    id: string,
    status: RawRequirementAssessment['status'],
    evidenceIds: string[],
    note?: string
  ): RawRequirementAssessment => ({ id, status, evidenceIds, note });

  it('counts a required item three times as much as a preferred one, and a partial as half', () => {
    const requirements = [requirement('a'), requirement('b', 'preferred'), requirement('c')];
    const score = (...assessments: RawRequirementAssessment[]) =>
      evaluateFit(requirements, assessments, profile).matchScore;
    expect(score(assess('a', 'supported', [PROOF]))).toBe(43); // 3 of 7
    expect(score(assess('b', 'supported', [PROOF]))).toBe(14); // 1 of 7
    expect(score(assess('a', 'partial', [PROOF]))).toBe(21); // 1.5 of 7
    expect(score(...requirements.map(({ id }) => assess(id, 'supported', [PROOF])))).toBe(100);
    expect(score()).toBe(0);
  });

  it('scores a job without requirements as zero instead of failing', () => {
    expect(evaluateFit([], [], profile)).toEqual({ matchScore: 0, requirements: [] });
  });

  it('counts only evidence that exists, and drops the note of a claim without any', () => {
    const { requirements } = evaluateFit(
      [requirement('a'), requirement('b')],
      [
        assess('a', 'supported', ['invented'], 'Tem 10 anos.'),
        assess('b', 'supported', [PROOF, 'invented', PROOF], ' Usa na Fintech X. ')
      ],
      profile
    );
    expect(requirements).toEqual([
      expect.objectContaining({ status: 'missing', evidenceIds: [], note: '' }),
      expect.objectContaining({
        status: 'supported',
        evidenceIds: [PROOF],
        note: 'Usa na Fintech X.'
      })
    ]);
  });

  it('takes what the person only declares, such as a skill list, as partial at most', () => {
    const { requirements } = evaluateFit(
      [requirement('declared'), requirement('both')],
      [
        assess('declared', 'supported', [DECLARED, 'default-profile'], 'Está nas habilidades.'),
        assess('both', 'supported', [DECLARED, PROOF])
      ],
      profile
    );
    expect(requirements.map(({ status }) => status)).toEqual(['partial', 'supported']);
    // The evidence is real, so what the model said about it still stands.
    expect(requirements[0]!.note).toBe('Está nas habilidades.');
  });

  it('compares the years a job asks for with the years it cites', () => {
    const timeline = [
      { id: 'timeline:total', text: '4 anos', years: 4 },
      { id: 'timeline:node', text: 'Node.js', years: undefined }
    ];
    const statusWith = (minYears: number, evidenceIds: string[]) =>
      evaluateFit(
        [requirement('years', 'required', minYears)],
        [assess('years', 'supported', evidenceIds)],
        profile,
        { timeline }
      ).requirements[0]!.status;
    expect(statusWith(4, ['timeline:total'])).toBe('supported');
    expect(statusWith(5, ['timeline:total'])).toBe('partial');
    // No computed years are cited, so nothing contradicts the assessment.
    expect(statusWith(5, [PROOF])).toBe('supported');
    expect(statusWith(5, ['timeline:node'])).toBe('supported');
  });

  it('keeps the focus the user gave each requirement', () => {
    const { requirements } = evaluateFit([requirement('a'), requirement('b')], [], profile, {
      focus: ({ id }) => (id === 'a' ? 'highlight' : 'normal')
    });
    expect(requirements.map(({ focus }) => focus)).toEqual(['highlight', 'normal']);
  });
});
