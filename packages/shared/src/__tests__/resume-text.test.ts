import { describe, expect, it } from 'vitest';
import {
  aliasGroup,
  equivalentTerms,
  inviteMessage,
  normalizeProposalText,
  planHeadline,
  resolveSkillSelection,
  withPlanHeadline,
  type SkillCategoryProposal
} from '../index.js';
import { buildPlan, planText } from './fixtures.js';

describe('normalizeProposalText', () => {
  it('ignores what the eye cannot see: spacing, zero-width characters and accent encoding', () => {
    expect(normalizeProposalText('  Criou\n\tAPIs\u200B em  Go\uFEFF ')).toBe('Criou APIs em Go');
    expect(normalizeProposalText('Experie\u0302ncia')).toBe('Experiência');
  });
});

describe('resolveSkillSelection', () => {
  const category = (overrides: Partial<SkillCategoryProposal>): SkillCategoryProposal => ({
    id: 'sk-1',
    name: 'Backend',
    originalSkills: ['Go'],
    proposedSkills: ['Rust'],
    included: true,
    reason: '',
    ...overrides
  });

  it('prefers what the user picked, then the proposal, then the profile', () => {
    expect(resolveSkillSelection(category({ finalSkills: ['C'] }))).toEqual(['C']);
    expect(resolveSkillSelection(category({}))).toEqual(['Rust']);
    expect(resolveSkillSelection(category({ proposedSkills: [] }))).toEqual(['Go']);
  });

  it('keeps an empty pick empty: the user removed every skill', () => {
    expect(resolveSkillSelection(category({ finalSkills: [] }))).toEqual([]);
  });

  it('falls back to the current profile for a category stored without skills', () => {
    const empty = category({ originalSkills: [], proposedSkills: [] });
    expect(resolveSkillSelection(empty, ['Zig'])).toEqual(['Zig']);
    expect(resolveSkillSelection(empty)).toEqual([]);
  });
});

describe('plan headline', () => {
  const basics = { headline: 'Desenvolvedora' };

  it('is the item of the plan when there is one', () => {
    const headline = { ...planText('Engenheira'), included: true as const };
    expect(planHeadline(buildPlan({ headline }), basics)).toBe(headline);
  });

  it('does not count a legacy edit equal to the profile as an edit', () => {
    const plan = buildPlan({ resumeEdits: { basics: { headline: ' Desenvolvedora ' } } });
    expect(planHeadline(plan, basics)).toMatchObject({
      decision: 'approved',
      finalText: 'Desenvolvedora'
    });
  });

  it('leaves an up-to-date plan as it is, and only adds the item to one without it', () => {
    const headline = { ...planText('Engenheira'), included: true as const };
    const current = buildPlan({ headline });
    expect(withPlanHeadline(current, basics)).toBe(current);
    expect(withPlanHeadline(buildPlan(), basics)).toEqual(
      buildPlan({ headline: planHeadline(buildPlan(), basics) })
    );
  });

  it('keeps the other edits of a plan when it moves the legacy headline out of them', () => {
    const plan = buildPlan({
      resumeEdits: {
        basics: { headline: 'Dev Backend' },
        languages: { 'lang-1': { proficiency: 'Fluente' } }
      }
    });
    const { headline, resumeEdits } = withPlanHeadline(plan, basics);
    expect(headline).toMatchObject({ decision: 'edited', finalText: 'Dev Backend' });
    expect(resumeEdits).toEqual({ languages: { 'lang-1': { proficiency: 'Fluente' } } });

    const located = buildPlan({
      resumeEdits: { basics: { headline: 'Dev Backend', location: 'Recife' } }
    });
    expect(withPlanHeadline(located, basics).resumeEdits).toEqual({
      basics: { location: 'Recife' }
    });
  });
});

describe('term aliases', () => {
  it('reads any spelling of a technology, whatever its case and spacing', () => {
    expect(aliasGroup(' postgres ')).toEqual(['postgresql', 'postgres']);
    expect(aliasGroup('POSTGRESQL')).toEqual(aliasGroup('Postgres'));
    expect(aliasGroup('COBOL')).toBeUndefined();
  });

  it('lets an ambiguous spelling stand only for itself', () => {
    expect(aliasGroup('Go')).toContain('golang');
    expect(equivalentTerms('Go')).toEqual(['go', 'golang']);
    expect(equivalentTerms('Golang')).not.toContain('go');
    expect(equivalentTerms('  ')).toEqual([]);
  });
});

describe('inviteMessage', () => {
  const invite = { email: 'ana@exemplo.com', appUrl: 'https://app.exemplo.com' };

  it('says who invited, where to go and which email to use', () => {
    const text = inviteMessage({ ...invite, invitedBy: 'Marina' });
    expect(text).toMatch(/^Marina convidou você para o Vitfolio/);
    expect(text).toContain('abra https://app.exemplo.com/login e');
    expect(text).toContain(invite.email);
  });

  it('names nobody in the text an admin sends themselves', () => {
    expect(inviteMessage(invite)).toMatch(/^Você tem um convite para o Vitfolio/);
  });
});
