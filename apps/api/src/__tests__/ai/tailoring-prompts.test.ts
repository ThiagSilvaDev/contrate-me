import { describe, expect, it } from 'vitest';
import { BANNED_PHRASES } from '@contrate-me/shared';
import {
  analyzeJobPrompt,
  assessFitPrompt,
  chatEditPrompt,
  evidenceQuestionsPrompt,
  proposeFromFitPrompt,
  proposeTailoringPrompt
} from '../../services/ai/prompts.js';

describe('tailoring prompts', () => {
  const prompts = {
    analyzeJobPrompt,
    assessFitPrompt,
    evidenceQuestionsPrompt,
    proposeTailoringPrompt,
    proposeFromFitPrompt,
    chatEditPrompt
  };
  const writingPrompts = [proposeTailoringPrompt, proposeFromFitPrompt, chatEditPrompt];

  it('uses the same labeled sections, in order, and keeps JSON mode', () => {
    const headings = ['Goal:', 'Inputs:', 'Hard rules:', 'Writing guidelines:', 'Response format:'];
    for (const [name, prompt] of Object.entries(prompts)) {
      const positions = headings.map((heading) => prompt.indexOf(`${heading}\n`));
      expect(
        positions.every((position) => position >= 0),
        name
      ).toBe(true);
      expect(
        [...positions].sort((a, b) => a - b),
        name
      ).toEqual(positions);
      expect(prompt, name).toContain('JSON');
    }
  });

  it('lists the exported banned phrases and drops the same-length rewrite rule', () => {
    expect(BANNED_PHRASES.pt).toContain('responsável por');
    expect(BANNED_PHRASES.en).toContain('results-driven');
    for (const prompt of writingPrompts) {
      for (const phrase of [...BANNED_PHRASES.pt, ...BANNED_PHRASES.en]) {
        expect(prompt).toContain(`"${phrase}"`);
      }
      expect(prompt).not.toMatch(/similar length|tamanho semelhante/);
      expect(prompt).toContain('Fictional example (do not copy its facts, numbers or terms)');
      expect(prompt).not.toContain('Desenvolveu APIs.');
    }
  });

  it('grounds the fictional rewrite example in its own source', () => {
    const [, source, rewrite] =
      /Source: "([^"]+)" Rewrite: "([^"]+)"/.exec(proposeTailoringPrompt) ?? [];
    expect(source).toBeTruthy();
    for (const value of rewrite.match(/\d+|Python/g) ?? []) expect(source).toContain(value);
  });
});
