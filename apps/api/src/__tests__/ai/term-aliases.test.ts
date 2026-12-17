import { describe, expect, it } from 'vitest';
import { aliasGroup, equivalentTerms, type FullProfile } from '@contrate-me/shared';
import {
  applyPlanPatch,
  basePlan,
  containsEquivalentTerm,
  expandKnownTerms,
  patchGroundedText,
  planPatchSchema,
  projectProfile,
  type RewriteRejection
} from '../../services/ai/index.js';
import { timelineEvidence } from '../../services/ai/timeline.js';

const profile = {
  basics: {
    id: 'default-profile',
    fullName: 'Ana Costa',
    headline: 'Desenvolvedora',
    email: '',
    phone: '',
    location: '',
    linkedinUrl: '',
    githubUrl: '',
    portfolioUrl: '',
    summary: 'Desenvolvedora JS e Postgres.',
    updatedAt: ''
  },
  experiences: [
    {
      id: 'exp-1',
      profileId: 'default-profile',
      company: 'Fintech X',
      role: 'Backend Dev',
      location: '',
      startDate: '2020',
      endDate: '',
      isCurrent: true,
      sortOrder: 0,
      bullets: [
        {
          id: 'b-1',
          experienceId: 'exp-1',
          content: 'Construiu APIs em JS e Postgres no AWS, com deploy em K8s.',
          sortOrder: 0
        },
        {
          id: 'b-2',
          experienceId: 'exp-1',
          content: 'Ajudou o time a go live com a nova versão.',
          sortOrder: 1
        }
      ]
    }
  ],
  projects: [],
  educations: [],
  skillCategories: [
    {
      id: 'sk-1',
      profileId: 'default-profile',
      name: 'Backend',
      skills: ['JS', 'Postgres', 'Docker'],
      sortOrder: 0
    }
  ],
  certifications: [],
  languages: []
} as FullProfile;

const projected = projectProfile(profile);
const plan = basePlan(profile);

function rewrite(bulletId: string, proposed: string, knownTerms: string[]) {
  const rejections: RewriteRejection[] = [];
  const bullet = plan.experiences[0].bullets.find(({ id }) => id === bulletId)!;
  const source = projected.experiences[0].bullets.find(({ id }) => id === bulletId)!;
  const result = patchGroundedText(
    bullet,
    { proposed, evidenceIds: [bulletId] },
    [{ id: bulletId, text: source.content }],
    expandKnownTerms(knownTerms),
    (rejection) => rejections.push(rejection),
    bulletId
  );
  return { accepted: result.finalText === proposed, rejections };
}

describe('term aliases', () => {
  it('groups unambiguous equivalents by normalized key', () => {
    expect(equivalentTerms('javascript')).toEqual(['javascript', 'js']);
    expect(equivalentTerms(' K8S ')).toEqual(['k8s', 'kubernetes']);
    expect(equivalentTerms('Inteligência Artificial')).toContain('ia');
    expect(equivalentTerms('Docker')).toEqual(['docker']);
    expect(equivalentTerms('')).toEqual([]);
    expect(aliasGroup('Rust')).toBeUndefined();
  });

  it('never lets an ambiguous spelling stand for its equivalents', () => {
    expect(equivalentTerms('Golang')).toEqual(['golang']);
    expect(equivalentTerms('Go')).toEqual(['go', 'golang']);
    expect(equivalentTerms('Node.js')).not.toContain('node');
    expect(expandKnownTerms(['Golang', 'NodeJS'])).toEqual(['golang', 'nodejs', 'node.js']);
    expect(containsEquivalentTerm('Vamos go live', 'Golang')).toBe(false);
    expect(containsEquivalentTerm('Serviços em Golang', 'Go')).toBe(true);
    expect(containsEquivalentTerm('Kubernetes node pools', 'Node.js')).toBe(false);
  });

  it('keeps unrelated technologies apart', () => {
    expect(containsEquivalentTerm('APIs em Java', 'JavaScript')).toBe(false);
    expect(containsEquivalentTerm('React Native', 'React Native')).toBe(true);
    expect(aliasGroup('React Native')).toBeUndefined();
    expect(containsEquivalentTerm('Pipelines de CI', 'CI/CD')).toBe(false);
  });
});

describe('evidence guard with term aliases', () => {
  it('accepts the job spelling of a term the source spells differently', () => {
    const result = rewrite(
      'b-1',
      'Construiu APIs em JavaScript e PostgreSQL na Amazon Web Services, com deploy em Kubernetes.',
      ['JavaScript', 'PostgreSQL', 'Amazon Web Services', 'Kubernetes']
    );
    expect(result).toEqual({ accepted: true, rejections: [] });
  });

  it('accepts the combined "Full Name (ACRONYM)" form', () => {
    const result = rewrite(
      'b-1',
      'Construiu APIs em JS e Postgres na Amazon Web Services (AWS), com deploy em K8s.',
      ['AWS']
    );
    expect(result.accepted).toBe(true);
  });

  it('polices an alias of a known term that the source lacks', () => {
    const result = rewrite('b-2', 'Ajudou o time a lançar a versão em Kubernetes.', ['K8s']);
    expect(result).toEqual({
      accepted: false,
      rejections: [{ id: 'b-2', reason: 'term', values: ['kubernetes'] }]
    });
  });

  it('rejects a non-equivalent technology', () => {
    const result = rewrite('b-1', 'Construiu APIs em Java e Postgres no AWS.', ['Java']);
    expect(result.rejections).toEqual([{ id: 'b-1', reason: 'term', values: ['java'] }]);
  });

  it('does not take a common word as evidence for a technology', () => {
    const result = rewrite('b-2', 'Ajudou o time a lançar a nova versão em Golang.', ['Go']);
    expect(result.rejections).toEqual([{ id: 'b-2', reason: 'term', values: ['golang'] }]);
  });

  it('maps skills picked in the job spelling back to the stored skill', () => {
    const patch = planPatchSchema.parse({
      skillCategories: [{ id: 'sk-1', proposedSkills: ['PostgreSQL', 'JavaScript', 'Rust'] }]
    });
    const next = applyPlanPatch(plan, patch, projected, ['PostgreSQL', 'JavaScript']);
    expect(next.skillCategories[0].finalSkills).toEqual(['Postgres', 'JS']);
  });

  it('counts experiences that spell a term differently in the timeline evidence', () => {
    const evidence = timelineEvidence(projected, new Date(2026, 11, 4), ['Kubernetes', 'Golang']);
    expect(evidence.map(({ id }) => id)).toEqual(['timeline-total', 'timeline-kubernetes']);
  });
});
