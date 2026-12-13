import { normalizeLookupKey } from './formatting.js';

/**
 * Curated groups of equivalent technology and field names, so a rewrite can mirror
 * the job's spelling ("JavaScript") of a term the profile writes differently ("JS").
 *
 * Safety rules, because an alias widens what counts as evidence for a claim:
 * - Only unambiguous equivalences: the same technology or field, never a related
 *   one (Java is not JavaScript, React Native is not React, CI is not CI/CD).
 * - A spelling that is also a common word ("go", "node") is listed under
 *   `ambiguous`. It is matched only as itself: it may be written when an
 *   unambiguous equivalent is in the source ("Golang" supports "Go"), but it never
 *   counts as evidence for the others ("let's go" does not support "Golang") and
 *   is never added to the policed known terms.
 * - Keys are compared after `normalizeLookupKey` (case-insensitive, accents kept),
 *   so accent-less spellings common in job ads are listed explicitly.
 */
export interface TermAliasGroup {
  terms: readonly string[];
  ambiguous?: readonly string[];
}

export const TERM_ALIAS_GROUPS: readonly TermAliasGroup[] = [
  { terms: ['JavaScript', 'JS'] },
  { terms: ['TypeScript', 'TS'] },
  { terms: ['Node.js', 'NodeJS'], ambiguous: ['Node'] },
  { terms: ['React', 'React.js', 'ReactJS'] },
  { terms: ['Vue', 'Vue.js', 'VueJS'] },
  { terms: ['Next.js', 'NextJS'] },
  { terms: ['PostgreSQL', 'Postgres'] },
  { terms: ['Kubernetes', 'K8s'] },
  { terms: ['Amazon Web Services', 'AWS'] },
  { terms: ['Google Cloud Platform', 'Google Cloud', 'GCP'] },
  { terms: ['Microsoft Azure', 'Azure'] },
  { terms: ['Golang'], ambiguous: ['Go'] },
  { terms: ['C#', 'CSharp'] },
  { terms: ['.NET', 'dotnet'] },
  { terms: ['CI/CD', 'CICD', 'CI-CD'] },
  {
    terms: [
      'Machine Learning',
      'ML',
      'Aprendizado de Máquina',
      'Aprendizado de Maquina',
      'Aprendizagem de Máquina'
    ]
  },
  {
    terms: [
      'Artificial Intelligence',
      'AI',
      'IA',
      'Inteligência Artificial',
      'Inteligencia Artificial'
    ]
  },
  { terms: ['User Experience', 'UX', 'Experiência do Usuário', 'Experiencia do Usuario'] },
  { terms: ['User Interface', 'UI', 'Interface do Usuário', 'Interface do Usuario'] },
  { terms: ['Business Intelligence', 'BI'] },
  { terms: ['Natural Language Processing', 'NLP', 'Processamento de Linguagem Natural', 'PLN'] },
  { terms: ['Large Language Model', 'LLM'] },
  { terms: ['Large Language Models', 'LLMs'] },
  { terms: ['Search Engine Optimization', 'SEO'] },
  { terms: ['Test-Driven Development', 'TDD'] },
  { terms: ['Domain-Driven Design', 'DDD'] },
  { terms: ['Infrastructure as Code', 'IaC'] },
  { terms: ['Site Reliability Engineering', 'SRE'] },
  { terms: ['Object-Oriented Programming', 'OOP', 'Programação Orientada a Objetos', 'POO'] }
];

interface IndexedGroup {
  strong: string[];
  ambiguous: Set<string>;
}

const GROUP_BY_KEY: ReadonlyMap<string, IndexedGroup> = (() => {
  const index = new Map<string, IndexedGroup>();
  for (const { terms, ambiguous = [] } of TERM_ALIAS_GROUPS) {
    const group = {
      strong: terms.map(normalizeLookupKey),
      ambiguous: new Set(ambiguous.map(normalizeLookupKey))
    };
    for (const key of [...group.strong, ...group.ambiguous]) index.set(key, group);
  }
  return index;
})();

/** Every normalized spelling in the term's group, or undefined for an unknown term. */
export function aliasGroup(term: string): string[] | undefined {
  const group = GROUP_BY_KEY.get(normalizeLookupKey(term));
  return group && [...group.strong, ...group.ambiguous];
}

/**
 * Normalized spellings whose presence in a source supports `term`: the term itself
 * plus its unambiguous equivalents. An ambiguous spelling supports only itself.
 */
export function equivalentTerms(term: string): string[] {
  const key = normalizeLookupKey(term);
  if (!key) return [];
  const group = GROUP_BY_KEY.get(key);
  return group ? [...new Set([key, ...group.strong])] : [key];
}
