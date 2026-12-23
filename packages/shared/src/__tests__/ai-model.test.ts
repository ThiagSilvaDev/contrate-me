import { describe, expect, it } from 'vitest';
import {
  AI_MODELS,
  AI_STEPS,
  DEFAULT_MODEL_CHOICE,
  MODEL_INFO,
  modelProviders,
  normalizeModelChoice,
  stepModel,
  withLegacyReasoning
} from '../index.js';

describe('stepModel', () => {
  it('runs every step with the model the user picked', () => {
    for (const step of AI_STEPS) {
      expect(stepModel(step, { model: 'deepseek-flash', reasoning: 'low' })).toEqual({
        model: 'deepseek-flash',
        reasoning: 'low'
      });
    }
  });

  it('gives each step, under "auto", a thinking level its model offers', () => {
    for (const step of AI_STEPS) {
      const { model, reasoning } = stepModel(step, DEFAULT_MODEL_CHOICE);
      expect(AI_MODELS, step).toContain(model);
      expect(MODEL_INFO[model].reasoning, step).toContain(reasoning);
    }
  });
});

describe('modelProviders', () => {
  it('names the provider of a model, and all that "auto" needs', () => {
    expect(modelProviders('deepseek-flash')).toEqual(['deepseek']);
    expect(modelProviders('gpt-6.2-sol')).toEqual(['openai']);
    expect(modelProviders('auto')).toEqual(['deepseek', 'openai']);
  });
});

describe('normalizeModelChoice', () => {
  it('keeps a thinking level the model offers', () => {
    const choice = { model: 'gpt-6.2-sol', reasoning: 'high' } as const;
    expect(normalizeModelChoice(choice)).toEqual(choice);
  });

  it('moves to the next level up, or to the highest one', () => {
    const level = (model: 'deepseek-flash' | 'gpt-6.2-sol', reasoning: 'off' | 'medium' | 'max') =>
      normalizeModelChoice({ model, reasoning }).reasoning;
    expect(level('gpt-6.2-sol', 'off')).toBe('medium');
    expect(level('deepseek-flash', 'medium')).toBe('high');
    expect(level('gpt-6.2-sol', 'max')).toBe('high');
  });

  it('has no thinking level of its own for "auto"', () => {
    expect(normalizeModelChoice({ model: 'auto', reasoning: 'max' })).toEqual(DEFAULT_MODEL_CHOICE);
  });
});

describe('withLegacyReasoning', () => {
  it('fills the level a discontinued model implied, unless the request names one', () => {
    expect(withLegacyReasoning({ model: 'deepseek-reasoner' })).toEqual({
      model: 'deepseek-reasoner',
      reasoning: 'high'
    });
    const named = { model: 'deepseek-reasoner', reasoning: 'off' };
    expect(withLegacyReasoning(named)).toBe(named);
  });

  it('leaves anything else as it came', () => {
    const current = { model: 'deepseek-flash' };
    expect(withLegacyReasoning(current)).toBe(current);
    expect(withLegacyReasoning(null)).toBeNull();
    expect(withLegacyReasoning('texto')).toBe('texto');
  });
});
