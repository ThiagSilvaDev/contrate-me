import { describe, expect, it } from 'vitest';
import type { SkillCategoryProposal, TailoringPlan } from '@contrate-me/shared';
import {
  computeDecisionSummary,
  computeKeywordCoverage,
  bulletNeedsReview,
  countReviewChanges,
  createEmptyTailoringPlan,
  differsFromOriginalText,
  getCategoryAvailableSkills,
  getCategoryHiddenSkills,
  getMatchScoreMeta,
  inclusionSummary,
  hasProposalAiChange,
  hasSkillCategoryAiChange,
  isSkillSelected,
  moveCategorySkill,
  sameSkillList,
  toggleCategorySkillList,
  toggleIdInList
} from '../features/applications/review/review-metrics.js';

function createSamplePlan(): TailoringPlan {
  return {
    ...createEmptyTailoringPlan(),
    matchScore: 84,
    summary: {
      included: true,
      original: 'Engenheira backend.',
      proposed: 'Engenheira Full-Stack focada em TypeScript e Arquitetura Distribuída.',
      reason: 'Alinhado à vaga',
      decision: 'approved',
      finalText: 'Engenheira Full-Stack focada em TypeScript e Arquitetura Distribuída.'
    },
    experiences: [
      {
        id: 'exp-1',
        company: 'Acme Cloud',
        role: 'Senior Engineer',
        period: '2022 – Atual',
        included: true,
        reason: 'Relevante',
        bullets: [
          {
            id: 'b-1',
            original: 'Construiu APIs em Node.js.',
            proposed: 'Projetou APIs em Fastify com observabilidade.',
            reason: 'ATS',
            included: true,
            decision: 'original',
            finalText: 'Projetou APIs em Fastify com observabilidade.'
          },
          {
            id: 'b-2',
            original: 'Gerenciou Kubernetes.',
            proposed: 'Orquestrou Kubernetes.',
            reason: 'Opcional',
            included: false,
            decision: 'approved',
            finalText: 'Orquestrou Kubernetes.'
          }
        ]
      },
      {
        id: 'exp-2',
        company: 'Legacy Corp',
        role: 'Java Dev',
        period: '2019 – 2021',
        included: false,
        reason: 'Fora do escopo',
        bullets: [
          {
            id: 'b-3',
            original: 'Manteve monolito Java com Oracle.',
            proposed: 'Manteve monolito Java com Oracle.',
            reason: '',
            included: true,
            decision: 'approved',
            finalText: 'Manteve monolito Java com Oracle.'
          }
        ]
      }
    ],
    projects: [
      {
        id: 'proj-1',
        name: 'Contrate-me',
        techStack: ['Svelte', 'SQLite'],
        period: '2025 – Atual',
        included: true,
        reason: 'Projeto destaque',
        bullets: [
          {
            id: 'pb-1',
            original: 'Criou pipeline Docker.',
            proposed: 'Automatizou build Docker.',
            reason: '',
            included: true,
            decision: 'edited',
            finalText: 'Automatizou compilação LaTeX em Docker com foco em performance.'
          }
        ]
      }
    ],
    skillCategories: [
      {
        id: 'cat-1',
        name: 'Infraestrutura',
        originalSkills: ['Docker', 'AWS', 'Terraform'],
        proposedSkills: ['Docker', 'AWS'],
        finalSkills: ['Docker', 'PostgreSQL'],
        included: true,
        reason: ''
      },
      {
        id: 'cat-2',
        name: 'Mobile',
        originalSkills: ['Flutter'],
        proposedSkills: ['Flutter'],
        finalSkills: ['Flutter'],
        included: false,
        reason: ''
      }
    ],
    selectedEducationIds: ['edu-1', 'edu-2']
  };
}

describe('review-metrics', () => {
  it('counts the summary and bullets that changed or are hidden', () => {
    const plan = createSamplePlan();
    const bullet = (original: string, extra: object = {}) => ({
      id: original,
      original,
      proposed: original,
      finalText: original,
      included: true,
      decision: 'approved' as const,
      reason: '',
      ...extra
    });
    const unchanged = bullet('Sem mudança');
    const rewritten = bullet('Antes', { proposed: 'Depois', finalText: 'Depois' });
    const edited = bullet('Texto', { decision: 'edited' as const, finalText: 'Texto novo' });
    const hidden = bullet('Oculto', { included: false });
    expect([unchanged, rewritten, edited, hidden].map(bulletNeedsReview)).toEqual([
      false,
      true,
      true,
      true
    ]);

    plan.summary = { ...plan.summary, original: 'Resumo', proposed: 'Resumo', finalText: 'Resumo' };
    plan.experiences = [{ ...plan.experiences[0], bullets: [unchanged, rewritten] }];
    plan.projects = [{ ...plan.projects[0], bullets: [edited, hidden] }];
    expect(countReviewChanges(plan)).toBe(3);
    plan.summary.finalText = 'Resumo reescrito';
    expect(countReviewChanges(plan)).toBe(4);
  });

  it('counts and reviews the headline like the summary', () => {
    const plan = createSamplePlan();
    const base = countReviewChanges(plan);
    const summary = computeDecisionSummary(plan);
    plan.headline = {
      included: true,
      original: 'Engenheira',
      proposed: 'Engenheira Backend | Fastify',
      reason: '',
      decision: 'approved',
      finalText: 'Engenheira Backend | Fastify'
    };
    expect(countReviewChanges(plan)).toBe(base + 1);
    expect(computeDecisionSummary(plan)).toEqual({
      ...summary,
      aiRewrites: summary.aiRewrites + 1
    });
    expect(computeKeywordCoverage(plan, ['Fastify']).covered).toEqual(['Fastify']);
    plan.headline = { ...plan.headline, proposed: 'Engenheira', finalText: 'Engenheira' };
    expect(countReviewChanges(plan)).toBe(base);
  });

  it('counts AI rewrites, manual edits and originals among included items only', () => {
    const plan = createSamplePlan();
    // summary: approved AI rewrite; b-1: original; b-2/b-3: excluded; pb-1: edited
    expect(computeDecisionSummary(plan)).toEqual({ aiRewrites: 1, edited: 1, original: 1 });

    plan.experiences[0].bullets[0].decision = 'approved';
    plan.summary.included = false;
    expect(computeDecisionSummary(plan)).toEqual({ aiRewrites: 1, edited: 1, original: 0 });
  });

  it('computes keyword coverage using resolved proposal decisions and accent-insensitive matching', () => {
    const plan = createSamplePlan();

    expect(computeKeywordCoverage(plan, [])).toEqual({ covered: [], missing: [], percent: 0 });

    const coverage = computeKeywordCoverage(plan, [
      'TypeScript',
      'arquitetura distribuida', // accent-insensitive match against summary
      'Node.js', // matched because b-1 decision is 'original'
      'Fastify', // NOT matched because b-1 decision is 'original' (ignores proposed)
      'Docker', // matched in project bullet & skills
      'PostgreSQL', // matched in included skill category
      'Kubernetes', // excluded bullet
      'Oracle', // excluded experience
      'Flutter', // excluded skill category
      '   ' // blank keyword ignored
    ]);

    expect(coverage).toEqual({
      covered: ['TypeScript', 'arquitetura distribuida', 'Node.js', 'Docker', 'PostgreSQL'],
      missing: ['Fastify', 'Kubernetes', 'Oracle', 'Flutter'],
      percent: 56
    });
  });

  it('toggles, deduplicates, and checks category skills case-insensitively', () => {
    const category: SkillCategoryProposal = {
      id: 'cat-1',
      name: 'Backend',
      originalSkills: ['Node.js', 'TypeScript', 'GraphQL'],
      proposedSkills: ['Node.js', 'TypeScript'],
      finalSkills: ['TypeScript', 'Fastify'],
      included: true,
      reason: ''
    };

    expect(getCategoryAvailableSkills(category)).toEqual([
      'TypeScript',
      'Fastify',
      'Node.js',
      'GraphQL'
    ]);
    expect(isSkillSelected(category, 'typescript')).toBe(true);
    expect(isSkillSelected(category, 'GraphQL')).toBe(false);

    expect(toggleCategorySkillList(category, 'typescript')).toEqual(['Fastify']);
    expect(toggleCategorySkillList(category, 'GraphQL')).toEqual([
      'TypeScript',
      'Fastify',
      'GraphQL'
    ]);
  });

  it('reorders the selected skills of a category', () => {
    const category: SkillCategoryProposal = {
      id: 'cat-1',
      name: 'Backend',
      originalSkills: ['Node.js', 'TypeScript', 'GraphQL'],
      proposedSkills: ['Node.js', 'TypeScript'],
      finalSkills: ['Node.js', 'TypeScript', 'GraphQL'],
      included: true,
      reason: ''
    };
    expect(moveCategorySkill(category, 2, 0)).toEqual(['GraphQL', 'Node.js', 'TypeScript']);
    expect(moveCategorySkill(category, 0, 1)).toEqual(['TypeScript', 'Node.js', 'GraphQL']);
    expect(moveCategorySkill(category, 0, 3)).toEqual(['Node.js', 'TypeScript', 'GraphQL']);
  });

  it('tracks hidden skills and AI skill changes for a category', () => {
    const filtered: SkillCategoryProposal = {
      id: 'cat-1',
      name: 'Backend',
      originalSkills: ['Node.js', 'TypeScript', 'GraphQL'],
      proposedSkills: ['TypeScript', 'Node.js'],
      finalSkills: ['TypeScript', 'Node.js'],
      included: true,
      reason: ''
    };
    const unchanged: SkillCategoryProposal = {
      ...filtered,
      proposedSkills: ['node.js', 'TypeScript', 'GraphQL'],
      finalSkills: undefined
    };

    expect(sameSkillList(['Node.js', 'SQL'], ['node.js', 'sql'])).toBe(true);
    expect(sameSkillList(['Node.js', 'SQL'], ['SQL', 'Node.js'])).toBe(false);
    expect(hasSkillCategoryAiChange(filtered)).toBe(true);
    expect(hasSkillCategoryAiChange(unchanged)).toBe(false);
    expect(getCategoryHiddenSkills(filtered)).toEqual(['GraphQL']);
    expect(getCategoryHiddenSkills(unchanged)).toEqual([]);
  });

  it('maps match score thresholds to expected labels and colors', () => {
    expect(getMatchScoreMeta(80)).toEqual({
      color: 'text-success',
      label: 'Alta aderência'
    });
    expect(getMatchScoreMeta(79)).toEqual({
      color: 'text-primary',
      label: 'Boa aderência'
    });
    expect(getMatchScoreMeta(60)).toEqual({
      color: 'text-primary',
      label: 'Boa aderência'
    });
    expect(getMatchScoreMeta(59)).toEqual({
      color: 'text-warning',
      label: 'Aderência parcial'
    });
  });

  it('provides clean list toggling and text difference helpers', () => {
    expect(toggleIdInList(['a', 'b'], 'b')).toEqual(['a']);
    expect(toggleIdInList(['a'], 'c')).toEqual(['a', 'c']);
    expect(hasProposalAiChange('Original', 'Proposto')).toBe(true);
    expect(hasProposalAiChange('   ', 'Proposto')).toBe(false);
    expect(
      hasProposalAiChange(
        'múltiplos tipos de\nresposta e upload',
        'múltiplos tipos de resposta e upload'
      )
    ).toBe(false);
    expect(differsFromOriginalText('Texto', ' Texto ')).toBe(false);
    expect(differsFromOriginalText('linha 1\nlinha 2', 'linha 1  linha 2')).toBe(false);
    expect(differsFromOriginalText('Texto', 'Editado')).toBe(true);
  });
});

describe('inclusionSummary', () => {
  const forms = ['projeto', 'projetos'] as const;

  it('counts included and left-out records in pt-BR', () => {
    expect(inclusionSummary(2, 3, forms)).toBe('2 projetos entram no currículo, 1 fica de fora.');
    expect(inclusionSummary(1, 1, forms)).toBe('1 projeto entra no currículo.');
    expect(inclusionSummary(0, 2, forms)).toBe('0 projetos entram no currículo, 2 ficam de fora.');
  });
});
