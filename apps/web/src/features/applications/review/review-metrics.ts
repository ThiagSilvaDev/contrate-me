import {
  formatPeriod,
  normalizeLookupKey,
  normalizeProposalText,
  normalizeSearchText,
  resolveProposalText,
  resolveSkillSelection,
  type SkillCategoryProposal,
  type TailoringPlan
} from '@contrate-me/shared';
import { getMatchPresentation } from '../presentation.js';

/** How the selected text items will be written to the resume. */
export interface DecisionSummary {
  /** AI rewrites accepted as proposed. */
  aiRewrites: number;
  /** Items the user rewrote by hand. */
  edited: number;
  /** Items kept as in the Master Profile (or where the AI proposed no change). */
  original: number;
}

export interface KeywordCoverage {
  covered: string[];
  missing: string[];
  percent: number;
}

export interface MatchScoreMeta {
  color: string;
  label: string;
}

export function createEmptyTailoringPlan(): TailoringPlan {
  return {
    matchScore: 0,
    strengths: [],
    gaps: [],
    strategySummary: '',
    summary: {
      included: false,
      original: '',
      proposed: '',
      reason: '',
      decision: 'approved',
      finalText: ''
    },
    experiences: [],
    projects: [],
    skillCategories: [],
    selectedEducationIds: [],
    selectedCertificationIds: [],
    selectedLanguageIds: [],
    refinementHistory: []
  };
}

export function computeDecisionSummary(plan: TailoringPlan): DecisionSummary {
  const items: { original: string; proposed: string; decision: string; finalText: string }[] = [];
  if (plan.headline) items.push(plan.headline);
  if (plan.summary.included) items.push(plan.summary);
  for (const group of [...plan.experiences, ...plan.projects]) {
    if (!group.included) continue;
    for (const bullet of group.bullets) {
      if (bullet.included) items.push(bullet);
    }
  }

  const result: DecisionSummary = { aiRewrites: 0, edited: 0, original: 0 };
  for (const item of items) {
    if (item.decision === 'approved' && hasProposalAiChange(item.original, item.proposed)) {
      result.aiRewrites += 1;
    } else if (
      item.decision === 'edited' &&
      differsFromOriginalText(item.original, item.finalText)
    ) {
      result.edited += 1;
    } else {
      result.original += 1;
    }
  }
  return result;
}

export function computeKeywordCoverage(plan: TailoringPlan, keywords: string[]): KeywordCoverage {
  if (keywords.length === 0) {
    return { covered: [], missing: [], percent: 0 };
  }

  const parts: string[] = [];
  if (plan.headline) parts.push(resolveProposalText(plan.headline));
  if (plan.summary.included) parts.push(resolveProposalText(plan.summary));
  for (const exp of plan.experiences) {
    if (!exp.included) continue;
    parts.push(exp.role, exp.company);
    for (const b of exp.bullets) {
      if (b.included) parts.push(resolveProposalText(b));
    }
  }
  for (const proj of plan.projects) {
    if (!proj.included) continue;
    parts.push(proj.name, proj.techStack.join(' '));
    for (const b of proj.bullets) {
      if (b.included) parts.push(resolveProposalText(b));
    }
  }
  for (const cat of plan.skillCategories) {
    const skills = resolveSkillSelection(cat);
    if (cat.included && skills.length) parts.push(cat.name, skills.join(' '));
  }

  const corpus = normalizeSearchText(parts.join(' '));
  const covered: string[] = [];
  const missing: string[] = [];

  for (const kw of keywords) {
    const normalizedKw = normalizeSearchText(kw);
    if (!normalizedKw) continue;
    if (corpus.includes(normalizedKw)) {
      covered.push(kw);
    } else {
      missing.push(kw);
    }
  }

  const total = covered.length + missing.length;
  const percent = total > 0 ? Math.round((covered.length / total) * 100) : 0;
  return { covered, missing, percent };
}

export function getMatchScoreMeta(matchScore: number): MatchScoreMeta {
  const { label, tone } = getMatchPresentation(matchScore);
  return { color: tone.text, label };
}

/** Compares two skill lists in résumé order, ignoring case and extra whitespace. */
export function sameSkillList(a: readonly string[], b: readonly string[]): boolean {
  return (
    a.length === b.length &&
    a.every((skill, index) => normalizeLookupKey(skill) === normalizeLookupKey(b[index] ?? ''))
  );
}

/** True when the AI proposed a different skill selection or order than the Master Profile. */
export function hasSkillCategoryAiChange(cat: SkillCategoryProposal): boolean {
  return (
    cat.originalSkills.length > 0 &&
    cat.proposedSkills.length > 0 &&
    !sameSkillList(cat.originalSkills, cat.proposedSkills)
  );
}

/** Skills offered by the category that are currently hidden from this résumé. */
export function getCategoryHiddenSkills(cat: SkillCategoryProposal): string[] {
  const selected = new Set(resolveSkillSelection(cat).map(normalizeLookupKey));
  return getCategoryAvailableSkills(cat).filter(
    (skill) => !selected.has(normalizeLookupKey(skill))
  );
}

/** Selected skills first, in résumé order, then the hidden ones the category offers. */
export function getCategoryAvailableSkills(cat: SkillCategoryProposal): string[] {
  const merged: string[] = [];
  for (const s of [...resolveSkillSelection(cat), ...cat.proposedSkills, ...cat.originalSkills]) {
    const key = normalizeLookupKey(s);
    if (!merged.some((item) => normalizeLookupKey(item) === key)) {
      merged.push(s);
    }
  }
  return merged;
}

export function isSkillSelected(cat: SkillCategoryProposal, skill: string): boolean {
  const key = normalizeLookupKey(skill);
  return resolveSkillSelection(cat).some((item) => normalizeLookupKey(item) === key);
}

export function toggleCategorySkillList(cat: SkillCategoryProposal, skill: string): string[] {
  const key = normalizeLookupKey(skill);
  const selected = resolveSkillSelection(cat);
  if (isSkillSelected(cat, skill)) {
    return selected.filter((item) => normalizeLookupKey(item) !== key);
  }
  return [...selected, skill];
}

/** Moves a selected skill to another position of the résumé order. */
export function moveCategorySkill(
  cat: SkillCategoryProposal,
  fromIndex: number,
  toIndex: number
): string[] {
  const selected = [...resolveSkillSelection(cat)];
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= selected.length ||
    toIndex >= selected.length
  ) {
    return selected;
  }
  const [moved] = selected.splice(fromIndex, 1);
  selected.splice(toIndex, 0, moved);
  return selected;
}

export function toggleIdInList(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export function formatReviewPeriod(startDate?: string, endDate?: string): string {
  return formatPeriod(startDate, endDate);
}

export function hasProposalAiChange(original: string, proposed: string): boolean {
  const normalizedOriginal = normalizeProposalText(original);
  return normalizedOriginal.length > 0 && normalizeProposalText(proposed) !== normalizedOriginal;
}

export function differsFromOriginalText(original: string, finalText: string): boolean {
  const normalizedOriginal = normalizeProposalText(original);
  return normalizedOriginal.length > 0 && normalizeProposalText(finalText) !== normalizedOriginal;
}

interface ReviewableText {
  included: boolean;
  original: string;
  proposed: string;
  finalText: string;
}

/** A bullet worth reviewing: the AI or the user changed its text, or it is hidden. */
export function bulletNeedsReview(bullet: ReviewableText): boolean {
  return (
    !bullet.included ||
    hasProposalAiChange(bullet.original, bullet.proposed) ||
    differsFromOriginalText(bullet.original, bullet.finalText)
  );
}

const textChanged = (item: TailoringPlan['summary'] | undefined) =>
  Boolean(
    item &&
      (hasProposalAiChange(item.original, item.proposed) ||
        differsFromOriginalText(item.original, item.finalText))
  );

/** Headline, summary and bullets the review should show when only changes are listed. */
export function countReviewChanges(plan: TailoringPlan): number {
  return (
    Number(textChanged(plan.headline)) +
    Number(textChanged(plan.summary)) +
    [...plan.experiences, ...plan.projects]
      .flatMap(({ bullets }) => bullets)
      .filter(bulletNeedsReview).length
  );
}

/** Plural-aware noun pair, e.g. ["experiência", "experiências"]. */
export type NounForms = readonly [singular: string, plural: string];

/**
 * pt-BR sentence above a list of records that can be left out of the résumé,
 * e.g. "2 projetos entram no currículo, 1 fica de fora."
 */
export function inclusionSummary(included: number, total: number, [one, many]: NounForms): string {
  const excluded = total - included;
  const kept = `${included} ${included === 1 ? `${one} entra` : `${many} entram`} no currículo`;
  return excluded
    ? `${kept}, ${excluded} ${excluded === 1 ? 'fica' : 'ficam'} de fora.`
    : `${kept}.`;
}
