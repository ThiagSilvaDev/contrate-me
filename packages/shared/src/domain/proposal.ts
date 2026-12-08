import type { ProposalDecision, SkillCategoryProposal } from '../schemas/application.js';

export const NO_REFINEMENT_CHANGES_NOTE = 'Nenhuma alteração aplicável ao plano.';

export interface ProposalTextItem {
  original: string;
  proposed?: string;
  finalText: string;
  decision: ProposalDecision;
}

export function normalizeProposalText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[\u200B\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveProposalText(item: ProposalTextItem): string {
  if (item.decision === 'original') {
    return item.original.trim();
  }
  return item.finalText.trim() || item.proposed?.trim() || item.original.trim();
}

export function resolveSkillSelection(
  category: SkillCategoryProposal,
  fallback = category.originalSkills
): string[] {
  return (
    category.finalSkills ??
    (category.proposedSkills.length
      ? category.proposedSkills
      : category.originalSkills.length
        ? category.originalSkills
        : fallback)
  );
}
