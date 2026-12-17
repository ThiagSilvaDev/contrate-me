import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { planHash } from '../../repositories/application-repository.js';

describe('planHash', () => {
  const requirementAssessments = [{ text: 'Node.js', evidenceIds: ['bullet-1'] }];
  const plan = (summary: object) =>
    JSON.stringify({ requirementAssessments, summary: { finalText: 'Resumo.', ...summary } });

  it('ignores the sources of a rewrite and matches hashes stored before them', () => {
    const stored = createHash('sha256').update(plan({})).digest('hex');
    expect(planHash(plan({}))).toBe(stored);
    expect(planHash(plan({ evidenceIds: ['bullet-1'] }))).toBe(stored);
    expect(planHash(plan({ finalText: 'Outro.' }))).not.toBe(stored);
    expect(planHash(null)).toBeNull();
  });
});
