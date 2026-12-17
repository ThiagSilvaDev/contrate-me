import type { DensityPreset } from '../schemas/application.js';
import type { TailoredResumeData, TailoringPlan } from '../schemas/plan.js';
import { resolveProposalText } from './proposal.js';

/** Résumé length the AI proposal aims for; null leaves the length to relevance alone. */
export type TargetPages = 1 | 2 | null;

export const DEFAULT_TARGET_PAGES: TargetPages = 2;

/*
 * Words of summary and bullets that fit the single-column Word export, measured on
 * generated résumés: the first page also holds the header, skills and education,
 * so it fits fewer words than the pages after it. These are estimates for the
 * model, not a layout guarantee; the generated PDF reports the real page count.
 */
const FIRST_PAGE_WORDS = 240;
const EXTRA_PAGE_WORDS = 420;
const COMPACT_FACTOR = 1.15;

export function resumeWordBudget(targetPages: 1 | 2, density: DensityPreset = 'normal'): number {
  const words = FIRST_PAGE_WORDS + (targetPages - 1) * EXTRA_PAGE_WORDS;
  return Math.round(density === 'compact' ? words * COMPACT_FACTOR : words);
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Words and bullets the plan would print in the summary and in included records. */
export function planContentSize(plan: TailoringPlan): { words: number; bullets: number } {
  let words = plan.summary.included ? countWords(resolveProposalText(plan.summary)) : 0;
  let bullets = 0;
  for (const record of [...plan.experiences, ...plan.projects]) {
    if (!record.included) continue;
    for (const bullet of record.bullets) {
      if (!bullet.included) continue;
      bullets += 1;
      words += countWords(resolveProposalText(bullet));
    }
  }
  return { words, bullets };
}

function estimateWrappedLines(text: string, charsPerLine: number): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  let lines = 0;
  for (const segment of trimmed.split(/\r?\n/)) {
    const clean = segment.trim();
    if (!clean) continue;
    lines += Math.max(1, Math.ceil(clean.length / charsPerLine));
  }
  return lines;
}

/**
 * Rough A4 page count for the single-column Word layout, used as a live cue
 * while editing (the generated PDF reports the exact page count). Returns 0
 * when the résumé has no printable content yet.
 */
export function estimateResumePages(
  data: TailoredResumeData,
  density: DensityPreset = 'normal'
): number {
  const { basics } = data;
  const contacts = [basics.email, basics.phone, basics.location].some((v) => v.trim());
  const links = [basics.linkedinUrl, basics.githubUrl, basics.portfolioUrl].some((v) => v.trim());
  const hasContent = Boolean(
    basics.fullName.trim() ||
      basics.headline.trim() ||
      contacts ||
      links ||
      basics.summary.trim() ||
      data.experiences.length ||
      data.projects.length ||
      data.skillCategories.length ||
      data.educations.length ||
      data.certifications.length ||
      data.languages.length
  );
  if (!hasContent) return 0;

  const compact = density === 'compact';
  const charsPerLine = compact ? 96 : 86;
  const bulletCharsPerLine = compact ? 90 : 80;
  const pageCapacity = compact ? 56 : 47;
  const sectionHeading = compact ? 1.6 : 1.9;
  const bulletGap = compact ? 0.2 : 0.35;

  let lines = 0;
  if (basics.fullName.trim()) lines += 2.1;
  lines += estimateWrappedLines(basics.headline, charsPerLine) * 1.15;
  if (contacts) lines += 1.1;
  if (links) lines += 1.1;

  if (basics.summary.trim()) {
    lines += sectionHeading + estimateWrappedLines(basics.summary, charsPerLine) + 0.4;
  }

  if (data.experiences.length > 0) {
    lines += sectionHeading;
    for (const exp of data.experiences) {
      lines += 1.4;
      if (exp.subtitle?.trim()) lines += 1.1;
      if (exp.startDate.trim() || exp.endDate.trim() || exp.isCurrent || exp.location.trim()) {
        lines += 1.1;
      }
      for (const bullet of exp.bullets) {
        lines += estimateWrappedLines(bullet, bulletCharsPerLine) + bulletGap;
      }
    }
  }

  if (data.projects.length > 0) {
    lines += sectionHeading;
    for (const proj of data.projects) {
      lines += 1.4;
      if (
        proj.roleOrContext.trim() ||
        proj.startDate.trim() ||
        proj.endDate.trim() ||
        proj.isCurrent
      ) {
        lines += 1.1;
      }
      if (proj.techStack.length > 0) {
        lines += estimateWrappedLines(proj.techStack.join(', '), charsPerLine) + 0.2;
      }
      if (proj.url.trim() || proj.repoUrl.trim()) {
        lines += 1.1;
      }
      for (const bullet of proj.bullets) {
        lines += estimateWrappedLines(bullet, bulletCharsPerLine) + bulletGap;
      }
    }
  }

  if (data.skillCategories.length > 0 || data.languages.length > 0) {
    lines += sectionHeading;
    for (const cat of data.skillCategories) {
      const line = [cat.name, cat.skills.join(', ')].filter(Boolean).join(': ');
      lines += estimateWrappedLines(line, charsPerLine) + 0.25;
    }
    if (data.languages.length > 0) {
      const line = `Idiomas: ${data.languages.map((l) => [l.name, l.proficiency].filter(Boolean).join(' – ')).join(', ')}`;
      lines += estimateWrappedLines(line, charsPerLine) + 0.25;
    }
  }

  if (data.educations.length > 0) {
    lines += sectionHeading + data.educations.length * (compact ? 2.2 : 2.5);
  }

  if (data.certifications.length > 0) {
    lines += sectionHeading + data.certifications.length * (compact ? 2.1 : 2.4);
  }

  return Math.max(1, Math.ceil(lines / pageCapacity));
}
