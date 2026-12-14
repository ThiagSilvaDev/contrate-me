import { describe, expect, it } from 'vitest';
import {
  initialStep,
  workspaceSteps,
  type WorkspaceStepFacts
} from '../features/applications/workspace/workspace-steps.js';

const facts = (overrides: Partial<WorkspaceStepFacts> = {}): WorkspaceStepFacts => ({
  hasJobAnalysis: false,
  requirementCount: 0,
  hasDiagnosis: false,
  matchScore: null,
  weakRequirementCount: 0,
  hasPlan: false,
  reviewDirty: false,
  reviewCurrent: false,
  reviewChangeCount: 0,
  hasOutput: false,
  outputCurrent: false,
  canOpenOutput: false,
  generating: false,
  ...overrides
});

const byId = (input: Partial<WorkspaceStepFacts>) =>
  Object.fromEntries(workspaceSteps(facts(input)).map((step) => [step.id, step]));

describe('workspaceSteps', () => {
  it('only opens the job step for a new application', () => {
    const steps = workspaceSteps(facts());
    expect(steps.map(({ id, enabled }) => [id, enabled])).toEqual([
      ['job', true],
      ['diagnosis', false],
      ['review', false],
      ['output', false]
    ]);
    expect(steps.every(({ state }) => state === 'todo')).toBe(true);
  });

  it('summarizes the diagnosis with the score and the weak requirements', () => {
    const steps = byId({
      hasJobAnalysis: true,
      requirementCount: 6,
      hasDiagnosis: true,
      matchScore: 91,
      weakRequirementCount: 1
    });
    expect(steps.job.caption).toBe('6 requisitos');
    expect(steps.diagnosis.state).toBe('done');
    expect(steps.diagnosis.caption).toBe('91% · 1 ponto fraco');
    expect(byId({ hasDiagnosis: true, matchScore: 80 }).diagnosis.caption).toBe('80% de aderência');
  });

  it('flags unsaved review changes and stale files', () => {
    const steps = byId({
      hasJobAnalysis: true,
      hasPlan: true,
      reviewDirty: true,
      hasOutput: true,
      canOpenOutput: true
    });
    expect(steps.review).toMatchObject({ state: 'attention', caption: 'Alterações não salvas' });
    expect(steps.output).toMatchObject({ state: 'attention', caption: 'Desatualizado' });
  });

  it('marks the review approved and the files ready once they match', () => {
    const steps = byId({
      hasPlan: true,
      reviewCurrent: true,
      hasOutput: true,
      outputCurrent: true,
      canOpenOutput: true
    });
    expect(steps.review).toMatchObject({ state: 'done', caption: 'Aprovada' });
    expect(steps.output).toMatchObject({ state: 'done', caption: 'Arquivos prontos' });
  });

  it('counts pending review changes and shows generation progress', () => {
    const steps = byId({
      hasPlan: true,
      reviewChangeCount: 11,
      canOpenOutput: true,
      generating: true
    });
    expect(steps.review.caption).toBe('11 alterações');
    expect(steps.output).toMatchObject({ state: 'todo', caption: 'Gerando…', enabled: true });
  });
});

describe('initialStep', () => {
  const app = {
    status: 'analyzed',
    hasDocx: false,
    hasPdf: false,
    tailoringPlan: null,
    jobAnalysis: null
  };

  it('opens where the user left off', () => {
    expect(initialStep(app)).toBe('job');
    expect(initialStep({ ...app, jobAnalysis: {} })).toBe('diagnosis');
    expect(initialStep({ ...app, jobAnalysis: {}, tailoringPlan: {} })).toBe('review');
    expect(initialStep({ ...app, hasPdf: true, tailoringPlan: {} })).toBe('output');
    expect(initialStep({ ...app, status: 'reviewing', hasPdf: true, tailoringPlan: {} })).toBe(
      'review'
    );
  });
});
