import { describe, expect, it, vi } from 'vitest';
import {
  containsTerm,
  expandKnownTerms,
  extractNumericTokens,
  patchGroundedText,
  type Evidence,
  type RewriteRejection
} from '../../services/ai/evidence-guard.js';
import { rejectedRewritesFeedback } from '../../services/ai/prompts.js';
import { planText } from '../fixtures.js';

describe('containsTerm', () => {
  it.each([
    ['APIs em C++ e .NET', 'C++'],
    ['APIs em C++ e .NET', '.NET'],
    ['Experiência com NODE.JS', 'Node.js'],
    ['Uso de Google   Cloud', 'google cloud'],
    ['Análises em R, com gráficos', 'R'],
    // The same accents, written as one character or as letter and mark.
    ['Inteligência Artificial'.normalize('NFD'), 'Inteligência'.normalize('NFC')]
  ])('finds in %j the term %j', (text, term) => {
    expect(containsTerm(text, term)).toBe(true);
  });

  it.each([
    ['JavaScript e TypeScript', 'Java'],
    ['Interfaces em React', 'R'],
    ['Economizou R$ 500 e US$ 20', 'R'],
    // The dot is a dot, not any character.
    ['Nodexjs', 'Node.js'],
    ['Qualquer texto', '  ']
  ])('does not find in %j the term %j', (text, term) => {
    expect(containsTerm(text, term)).toBe(false);
  });
});

describe('extractNumericTokens', () => {
  it('reads figures as they are written, with their separators and percent sign', () => {
    expect(extractNumericTokens('De 1.200,50 para 40 % em 2024, 3x mais rápido')).toEqual([
      '1.200,50',
      '40%',
      '2024',
      '3'
    ]);
    expect(extractNumericTokens('Sem números')).toEqual([]);
  });
});

describe('a dotted name in a rewrite', () => {
  const terms = expandKnownTerms(['JavaScript', 'Node.js', 'Next.js']);
  const rejected = (proposed: string, source: string) => {
    const reject = vi.fn<(rejection: RewriteRejection) => void>();
    patchGroundedText(
      { ...planText('Fez a API.'), evidenceIds: [] },
      { proposed, evidenceIds: ['b'] },
      [{ id: 'b', text: source }],
      terms,
      reject
    );
    return reject.mock.calls.flatMap(([rejection]) =>
      'values' in rejection ? rejection.values : []
    );
  };

  it('does not claim JavaScript when the source has the same name', () => {
    expect(rejected('Criou a API em Node.js.', 'API em NodeJS')).toEqual([]);
    expect(rejected('Criou o site em Next.js.', 'Site em NextJS')).toEqual([]);
  });

  it('is still refused when the source does not have it', () => {
    expect(rejected('Criou a API em Node.js.', 'API da loja')).toContain('node.js');
    // Not a known term: only its "js" gives it away.
    expect(rejected('Criou a API em Express.js.', 'API da loja')).toEqual(['js']);
    expect(rejected('Criou a API em Node.js e JS.', 'API em NodeJS')).toEqual(['js']);
  });

  it('still supports a claim of JavaScript', () => {
    expect(rejected('Criou a API em JavaScript.', 'API em Node.js')).toEqual([]);
  });
});

describe('patchGroundedText', () => {
  const evidence: Evidence[] = [
    { id: 'bullet-1', text: 'Reduziu o tempo de resposta em 40% com Redis.' },
    { id: 'bullet-2', text: 'Atendeu 300 clientes em Python.' }
  ];
  const current = { ...planText('Melhorou o sistema.'), evidenceIds: ['bullet-2'] };

  function patch(
    fields: { proposed?: string; included?: boolean; evidenceIds?: string[]; reason?: string },
    terms: string[] = []
  ) {
    const reject = vi.fn<(rejection: RewriteRejection) => void>();
    const next = patchGroundedText(
      current,
      { evidenceIds: [], ...fields },
      evidence,
      terms,
      reject,
      'item'
    );
    return { next, rejections: reject.mock.calls.map(([rejection]) => rejection) };
  }

  it('accepts a rewrite whose facts are in the sources it cites, and records them once', () => {
    const { next, rejections } = patch({
      proposed: 'Cortou 40% do tempo de resposta com Redis.',
      evidenceIds: ['bullet-1', 'bullet-1'],
      reason: 'Mais direto'
    });
    expect(rejections).toEqual([]);
    expect(next).toMatchObject({
      decision: 'approved',
      finalText: 'Cortou 40% do tempo de resposta com Redis.',
      evidenceIds: ['bullet-1'],
      reason: 'Mais direto'
    });
  });

  it('refuses a number that only a source it did not cite has', () => {
    const { next, rejections } = patch({
      proposed: 'Atendeu 300 clientes, 300 por mês, com 40% menos tempo.',
      evidenceIds: ['bullet-1']
    });
    expect(rejections).toEqual([{ id: 'item', reason: 'number', values: ['300'] }]);
    expect(next.finalText).toBe('Melhorou o sistema.');
    expect(next.evidenceIds).toEqual(['bullet-2']);
  });

  it('refuses a known technology the cited sources do not mention', () => {
    const { next, rejections } = patch(
      { proposed: 'Usou Redis e Python.', evidenceIds: ['bullet-1'] },
      ['Redis', 'Python']
    );
    expect(rejections).toEqual([{ id: 'item', reason: 'term', values: ['Python'] }]);
    expect(next.finalText).toBe('Melhorou o sistema.');
  });

  it('refuses the whole rewrite when one of its sources does not exist', () => {
    const { rejections } = patch({
      proposed: 'Usou Redis.',
      evidenceIds: ['bullet-1', 'invented']
    });
    expect(rejections).toEqual([
      { id: 'item', reason: 'evidence', allowedIds: ['bullet-1', 'bullet-2'] }
    ]);
  });

  it('asks for no source when the wording stays the same', () => {
    const { next, rejections } = patch({ proposed: ' Melhorou o sistema. ', reason: 'Já é boa' });
    expect(rejections).toEqual([]);
    expect(next).toEqual({ ...current, reason: 'Já é boa' });
  });

  it('still hides an item whose rewrite it refused', () => {
    expect(patch({ included: false, proposed: 'Cresceu 90%.' }).next).toEqual({
      ...current,
      included: false
    });
  });

  it('leaves the item alone without a patch', () => {
    expect(patchGroundedText(current, undefined, evidence, [])).toBe(current);
  });
});

describe('What the model is told about refused rewrites', () => {
  it('names the reason of each one', () => {
    const feedback = rejectedRewritesFeedback([
      { id: 'a', reason: 'evidence', allowedIds: ['bullet-1'] },
      { id: 'b', reason: 'number', values: ['40%'] },
      { id: 'c', reason: 'term', values: ['Go', 'Rust'] },
      { id: 'd', reason: 'length', limit: 120 }
    ]);
    expect(feedback).toMatch(/- a: .*\(allowed: bullet-1\)/);
    expect(feedback).toMatch(/- b: numbers .*"40%"/);
    expect(feedback).toMatch(/- c: technical terms .*"Go", "Rust"/);
    expect(feedback).toMatch(/- d: longer than 120 characters/);
  });

  it('stays short: long source lists are left out and only some items are listed', () => {
    const allowedIds = Array.from({ length: 40 }, (_, index) => `source-${index}`);
    const rejections = Array.from({ length: 23 }, (_, index) => ({
      id: `item-${index}`,
      reason: 'evidence' as const,
      allowedIds
    }));
    const feedback = rejectedRewritesFeedback(rejections);
    expect(feedback).not.toContain('source-0');
    expect(feedback).toContain('- item-19:');
    expect(feedback).not.toContain('- item-20:');
    expect(feedback).toContain('- and 3 more items.');
  });
});
