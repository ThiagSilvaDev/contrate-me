import type OpenAI from 'openai';
import { describe, expect, it } from 'vitest';
import { adapterFor, completionRequest } from '../../services/ai/provider-adapters.js';

type Completion = OpenAI.Chat.Completions.ChatCompletion;

const MESSAGES = [{ role: 'user' as const, content: 'Oi' }];

describe('completionRequest', () => {
  it('turns DeepSeek thinking off, or on without the sampling settings it ignores', () => {
    const direct = completionRequest(
      { model: 'deepseek-flash', reasoning: 'off' },
      MESSAGES,
      false
    );
    expect(direct).toMatchObject({ thinking: { type: 'disabled' }, temperature: 0.2 });
    expect(direct).not.toHaveProperty('reasoning_effort');

    const thinking = completionRequest(
      { model: 'deepseek-flash', reasoning: 'max' },
      MESSAGES,
      false
    );
    expect(thinking).toMatchObject({ thinking: { type: 'enabled' }, reasoning_effort: 'max' });
    expect(thinking).not.toHaveProperty('temperature');
  });

  it('sends OpenAI only what it accepts', () => {
    const request = completionRequest(
      { model: 'gpt-6.2-sol', reasoning: 'medium' },
      MESSAGES,
      false
    );
    expect(Object.keys(request).sort()).toEqual([
      'max_completion_tokens',
      'messages',
      'model',
      'reasoning_effort',
      'response_format'
    ]);
    expect(
      completionRequest({ model: 'gpt-6.2-sol', reasoning: 'off' }, MESSAGES, false)
    ).not.toHaveProperty('reasoning_effort');
  });

  it('doubles the output budget of an answer that was cut short', () => {
    const budgets = (model: 'deepseek-flash' | 'gpt-6.2-sol') =>
      [false, true].map((double) => {
        const request = completionRequest({ model, reasoning: 'high' }, MESSAGES, double);
        return request.max_tokens ?? request.max_completion_tokens!;
      });
    for (const model of ['deepseek-flash', 'gpt-6.2-sol'] as const) {
      const [normal, doubled] = budgets(model);
      expect(doubled, model).toBe(normal! * 2);
    }
  });
});

describe('readAnswer', () => {
  it.each(['deepseek-flash', 'gpt-6.2-sol'] as const)(
    'reads an answer of %s without content as empty, so it is retried instead of failing',
    (model) => {
      const { readAnswer } = adapterFor(model);
      expect(readAnswer({ choices: [] } as unknown as Completion)).toMatchObject({
        content: '',
        truncated: false
      });
      const cut = { choices: [{ finish_reason: 'length', message: { content: null } }] };
      expect(readAnswer(cut as unknown as Completion)).toMatchObject({
        content: '',
        truncated: true
      });
    }
  );
});
