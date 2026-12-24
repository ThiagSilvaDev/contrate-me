import {
  equivalentTerms,
  normalizeLookupKey,
  normalizeProposalText,
  resolveProposalText,
  type FullProfile,
  type TailoringPlan
} from '@vitfolio/shared';

export interface Evidence {
  id: string;
  text: string;
  /** Whole years stated by a computed timeline item (see `timelineEvidence`). */
  years?: number;
}

export interface TextPatchInput {
  included?: boolean;
  proposed?: string;
  evidenceIds: string[];
  reason?: string;
}

/** Why the guard kept the current text instead of a proposed rewrite. */
export type RewriteRejection =
  /** `allowedIds`: the sources this item may cite. */
  | { id: string; reason: 'evidence'; allowedIds: string[] }
  | { id: string; reason: 'number' | 'term'; values: string[] }
  | { id: string; reason: 'length'; limit: number };

const NUMERIC_METRIC_REGEX = /\d+(?:[.,]\d+)*\s*%?/g;

export function projectProfile(profile: FullProfile) {
  return {
    basics: {
      id: profile.basics.id,
      headline: profile.basics.headline,
      summary: profile.basics.summary
    },
    experiences: profile.experiences.map(
      ({ id, company, role, startDate, endDate, isCurrent, bullets }) => ({
        id,
        company,
        role,
        startDate,
        endDate,
        isCurrent,
        bullets: bullets.map(({ id, content }) => ({ id, content }))
      })
    ),
    projects: profile.projects.map(
      ({ id, name, roleOrContext, techStack, startDate, endDate, isCurrent, bullets }) => ({
        id,
        name,
        roleOrContext,
        techStack,
        startDate,
        endDate,
        isCurrent,
        bullets: bullets.map(({ id, content }) => ({ id, content }))
      })
    ),
    educations: profile.educations.map(
      ({ id, institution, degree, fieldOfStudy, startDate, endDate }) => ({
        id,
        institution,
        degree,
        fieldOfStudy,
        startDate,
        endDate
      })
    ),
    certifications: profile.certifications.map(({ id, name, issuer, issueDate }) => ({
      id,
      name,
      issuer,
      issueDate
    })),
    languages: profile.languages.map(({ id, name, proficiency }) => ({ id, name, proficiency })),
    skillCategories: profile.skillCategories
      .filter(({ skills }) => skills.length > 0)
      .map(({ id, name, skills }) => ({ id, name, skills }))
  };
}

export type ProjectedProfile = ReturnType<typeof projectProfile>;

export function recordEvidence(
  record: ProjectedProfile['experiences'][number] | ProjectedProfile['projects'][number]
): Evidence[] {
  const { bullets, id, ...fields } = record;
  return [
    { id, text: Object.values(fields).flat().join(' ') },
    ...bullets.map(({ id: bulletId, content }) => ({ id: bulletId, text: content }))
  ];
}

export function profileEvidence(profile: ProjectedProfile): Evidence[] {
  return [
    { id: profile.basics.id, text: [profile.basics.headline, profile.basics.summary].join(' ') },
    ...profile.experiences.flatMap(recordEvidence),
    ...profile.projects.flatMap(recordEvidence),
    ...[
      ...profile.educations,
      ...profile.certifications,
      ...profile.languages,
      ...profile.skillCategories
    ].map(({ id, ...fields }) => ({ id, text: Object.values(fields).flat().join(' ') }))
  ].filter(({ text }) => text.trim().length > 0);
}

export function containsTerm(text: string, term: string): boolean {
  const escaped = normalizeLookupKey(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (
    Boolean(escaped) &&
    // "$" ends no word: "R$" and "US$" are currencies, not the skill "R".
    new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}$])`, 'u').test(
      normalizeLookupKey(text)
    )
  );
}

/**
 * Whether the text contains the term or an equivalent spelling of it (see
 * `equivalentTerms`): "JS" in a source supports "JavaScript" in a rewrite.
 */
export function containsEquivalentTerm(text: string, term: string): boolean {
  return equivalentTerms(term).some((alias) => containsTerm(text, alias));
}

const DOTTED_NAME = /[\p{L}\p{N}]+\.(?:js|io|ai)(?![\p{L}\p{N}])/giu;

/**
 * Whether a rewrite names the term without support in the sources. The end of a dotted name
 * they do support is not a term of its own: writing "Node.js" for a stated "NodeJS" claims no
 * "JS". In a name they do not support ("Express.js"), it still counts.
 */
export function namesUnstatedTerm(text: string, term: string, sources: string): boolean {
  if (!containsTerm(text, term) || containsEquivalentTerm(sources, term)) return false;
  const rest = text.replace(DOTTED_NAME, (name) =>
    containsEquivalentTerm(sources, name) ? ' ' : name
  );
  return containsTerm(rest, term);
}

/**
 * Known terms plus their unambiguous equivalents, so a rewrite that spells a known
 * term differently ("Kubernetes" for a job's "K8s") is still policed.
 */
export function expandKnownTerms(terms: string[]): string[] {
  return [...new Set(terms.flatMap(equivalentTerms))];
}

export function extractNumericTokens(text: string): string[] {
  // "40 %" and "40%" are the same figure.
  return text.match(NUMERIC_METRIC_REGEX)?.map((value) => value.replace(/\s+/g, '')) ?? [];
}

/**
 * Applies a text patch only when the rewrite is grounded in its cited evidence:
 * every number appears in the cited sources, and so does every known term or an
 * equivalent spelling of it. Callers pass `knownTerms` through `expandKnownTerms`.
 * An accepted rewrite keeps the ids it cited, replacing those of the text before it.
 * Each rejected rewrite is reported to `reject`, identified by `id`.
 */
export function patchGroundedText<T extends TailoringPlan['summary']>(
  current: T,
  patch: TextPatchInput | undefined,
  evidence: Evidence[],
  knownTerms: string[],
  reject: (rejection: RewriteRejection) => void = () => {},
  id = 'summary'
): T {
  if (!patch) return current;
  const next = { ...current, included: patch.included ?? current.included };
  const proposed = patch.proposed;
  const currentText = resolveProposalText(current);
  if (!proposed || normalizeProposalText(proposed) === normalizeProposalText(currentText)) {
    return { ...next, reason: patch.reason ?? current.reason };
  }

  const citedIds = new Set(patch.evidenceIds);
  const availableIds = new Set(evidence.map((source) => source.id));
  if (!citedIds.size || [...citedIds].some((cited) => !availableIds.has(cited))) {
    reject({ id, reason: 'evidence', allowedIds: [...availableIds] });
    return next;
  }

  const citedFacts = evidence
    .filter((source) => citedIds.has(source.id))
    .map(({ text }) => text)
    .join(' ');

  const sourceNumbers = new Set(extractNumericTokens(citedFacts));
  const newNumbers = extractNumericTokens(proposed).filter((value) => !sourceNumbers.has(value));
  if (newNumbers.length) {
    reject({ id, reason: 'number', values: [...new Set(newNumbers)] });
    return next;
  }

  const newTerms = knownTerms.filter((term) => namesUnstatedTerm(proposed, term, citedFacts));
  if (newTerms.length) {
    reject({ id, reason: 'term', values: newTerms });
    return next;
  }

  return {
    ...next,
    proposed,
    finalText: proposed,
    decision: 'approved',
    reason: patch.reason ?? current.reason,
    evidenceIds: [...citedIds]
  };
}
