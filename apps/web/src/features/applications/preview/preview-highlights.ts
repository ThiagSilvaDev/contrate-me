import {
  normalizeProposalText,
  planHeadline,
  resolveProposalText,
  resolveSkillSelection,
  type FullProfile,
  type ProposalTextItem,
  type TailoringPlan
} from '@contrate-me/shared';
import { reviewItemId } from '../fit/fit-evidence.js';
import { hasSkillCategoryAiChange, sameSkillList } from '../review/review-metrics.js';

export type PreviewChangeKind = 'ai' | 'edited';
export type ReviewTabTarget = 'review' | 'details';

export interface PreviewChange {
  kind: PreviewChangeKind;
  /** DOM id of the matching review item to scroll to and flash. */
  targetId: string;
  /** Which tab of InteractiveReviewStep contains the target. */
  tab: ReviewTabTarget;
  /** Short pt-BR cue for tooltips and accessible labels. */
  label: string;
}

export interface PreviewHighlights {
  headline: PreviewChange | null;
  basicsName: PreviewChange | null;
  basicsContact: PreviewChange | null;
  summary: PreviewChange | null;
  experienceHeaders: Map<string, PreviewChange>;
  experienceBullets: Map<string, (PreviewChange | null)[]>;
  projectHeaders: Map<string, PreviewChange>;
  projectBullets: Map<string, (PreviewChange | null)[]>;
  skillCategories: Map<string, PreviewChange>;
  languages: PreviewChange | null;
  educations: Map<string, PreviewChange>;
  certifications: Map<string, PreviewChange>;
  count: number;
}

function classifyProposalChange(item: ProposalTextItem): PreviewChangeKind | null {
  const resolved = resolveProposalText(item);
  if (normalizeProposalText(resolved) === normalizeProposalText(item.original)) {
    return null;
  }
  return item.decision === 'edited' ? 'edited' : 'ai';
}

function hasRecordEdits<T extends Record<string, unknown>>(
  original: T,
  edits: Partial<T> | undefined,
  ignoreKeys: readonly string[] = []
): boolean {
  if (!edits) return false;
  for (const [key, value] of Object.entries(edits)) {
    if (value === undefined || ignoreKeys.includes(key)) continue;
    const orig = original[key];
    if (Array.isArray(value) && Array.isArray(orig)) {
      if (value.length !== orig.length || value.some((item, idx) => item !== orig[idx])) {
        return true;
      }
    } else if (value !== orig) {
      return true;
    }
  }
  return false;
}

function bulletHighlights(
  bullets: TailoringPlan['experiences'][number]['bullets']
): (PreviewChange | null)[] {
  return bullets
    .filter((bullet) => bullet.included && Boolean(resolveProposalText(bullet)))
    .map((bullet) => {
      const kind = classifyProposalChange(bullet);
      if (!kind) return null;
      return {
        kind,
        targetId: reviewItemId(bullet.id),
        tab: 'review',
        label:
          kind === 'ai'
            ? 'Bullet ajustado pela IA — clique para revisar'
            : 'Bullet editado por você — clique para revisar'
      };
    });
}

/**
 * Computes which rendered items in the live preview differ from the Master Profile
 * because of an accepted AI suggestion or a manual user edit, along with the scroll
 * target in InteractiveReviewStep.
 */
export function buildPreviewHighlights(
  profile: FullProfile,
  plan: TailoringPlan
): PreviewHighlights {
  let count = 0;
  const track = <T extends PreviewChange | null>(change: T): T => {
    if (change) count += 1;
    return change;
  };

  const headlineItem = planHeadline(plan, profile.basics);
  const headlineKind = classifyProposalChange(headlineItem);
  const headline = track(
    headlineKind
      ? {
          kind: headlineKind,
          targetId: 'review-headline',
          tab: 'review',
          label:
            headlineKind === 'ai'
              ? 'Título ajustado pela IA — clique para revisar'
              : 'Título editado por você — clique para revisar'
        }
      : null
  );

  // The name and the contact lines render as separate blocks, so each gets its
  // own highlight instead of one change appearing twice in the preview.
  const basicsEdits = plan.resumeEdits?.basics;
  const basicsName = track(
    hasRecordEdits(profile.basics, basicsEdits && { fullName: basicsEdits.fullName })
      ? {
          kind: 'edited',
          targetId: 'resume-details-title',
          tab: 'details',
          label: 'Nome editado — clique para revisar'
        }
      : null
  );
  const basicsContact = track(
    hasRecordEdits(profile.basics, basicsEdits, ['headline', 'fullName'])
      ? {
          kind: 'edited',
          targetId: 'resume-details-title',
          tab: 'details',
          label: 'Dados de contato editados — clique para revisar'
        }
      : null
  );

  const summaryKind = plan.summary.included ? classifyProposalChange(plan.summary) : null;
  const summary = track(
    summaryKind
      ? {
          kind: summaryKind,
          targetId: 'review-summary',
          tab: 'review',
          label:
            summaryKind === 'ai'
              ? 'Resumo ajustado pela IA — clique para revisar'
              : 'Resumo editado por você — clique para revisar'
        }
      : null
  );

  const expById = new Map(profile.experiences.map((exp) => [exp.id, exp]));
  const experienceHeaders = new Map<string, PreviewChange>();
  const experienceBullets = new Map<string, (PreviewChange | null)[]>();
  for (const entry of plan.experiences) {
    const orig = expById.get(entry.id);
    if (!entry.included || !orig) continue;
    if (hasRecordEdits(orig, plan.resumeEdits?.experiences?.[entry.id])) {
      experienceHeaders.set(
        entry.id,
        track({
          kind: 'edited',
          targetId: 'resume-details-title',
          tab: 'details',
          label: 'Dados da experiência editados — clique para revisar'
        })
      );
    }
    const items = bulletHighlights(entry.bullets);
    for (const item of items) track(item);
    experienceBullets.set(entry.id, items);
  }

  const projById = new Map(profile.projects.map((proj) => [proj.id, proj]));
  const projectHeaders = new Map<string, PreviewChange>();
  const projectBullets = new Map<string, (PreviewChange | null)[]>();
  for (const entry of plan.projects) {
    const orig = projById.get(entry.id);
    if (!entry.included || !orig) continue;
    if (hasRecordEdits(orig, plan.resumeEdits?.projects?.[entry.id])) {
      projectHeaders.set(
        entry.id,
        track({
          kind: 'edited',
          targetId: 'resume-details-title',
          tab: 'details',
          label: 'Dados do projeto editados — clique para revisar'
        })
      );
    }
    const items = bulletHighlights(entry.bullets);
    for (const item of items) track(item);
    projectBullets.set(entry.id, items);
  }

  const skillsByCategoryId = new Map(profile.skillCategories.map((c) => [c.id, c.skills]));
  const skillCategories = new Map<string, PreviewChange>();
  for (const category of plan.skillCategories) {
    if (!category.included) continue;
    const selected = resolveSkillSelection(category, skillsByCategoryId.get(category.id))
      .map((skill) => skill.trim())
      .filter(Boolean);
    if (selected.length === 0) continue;
    const original = category.originalSkills.length
      ? category.originalSkills
      : (skillsByCategoryId.get(category.id) ?? []);
    if (!sameSkillList(selected, original)) {
      const kind: PreviewChangeKind =
        hasSkillCategoryAiChange(category) && sameSkillList(selected, category.proposedSkills)
          ? 'ai'
          : 'edited';
      skillCategories.set(
        category.id,
        track({
          kind,
          targetId: reviewItemId(category.id),
          tab: 'review',
          label:
            kind === 'ai'
              ? 'Habilidades ajustadas pela IA — clique para revisar'
              : 'Habilidades editadas por você — clique para revisar'
        })
      );
    }
  }

  const selectedLanguageIds = new Set(plan.selectedLanguageIds);
  const editedLanguage = profile.languages.some(
    (lang) =>
      selectedLanguageIds.has(lang.id) &&
      hasRecordEdits(lang, plan.resumeEdits?.languages?.[lang.id])
  );
  const languages = track(
    editedLanguage
      ? {
          kind: 'edited',
          targetId: 'resume-details-title',
          tab: 'details',
          label: 'Idiomas editados — clique para revisar'
        }
      : null
  );

  const selectedEducationIds = new Set(plan.selectedEducationIds);
  const educations = new Map<string, PreviewChange>();
  for (const edu of profile.educations) {
    if (
      selectedEducationIds.has(edu.id) &&
      hasRecordEdits(edu, plan.resumeEdits?.educations?.[edu.id])
    ) {
      educations.set(
        edu.id,
        track({
          kind: 'edited',
          targetId: 'resume-details-title',
          tab: 'details',
          label: 'Formação editada — clique para revisar'
        })
      );
    }
  }

  const selectedCertificationIds = new Set(plan.selectedCertificationIds);
  const certifications = new Map<string, PreviewChange>();
  for (const cert of profile.certifications) {
    if (
      selectedCertificationIds.has(cert.id) &&
      hasRecordEdits(cert, plan.resumeEdits?.certifications?.[cert.id])
    ) {
      certifications.set(
        cert.id,
        track({
          kind: 'edited',
          targetId: 'resume-details-title',
          tab: 'details',
          label: 'Certificação editada — clique para revisar'
        })
      );
    }
  }

  return {
    headline,
    basicsName,
    basicsContact,
    summary,
    experienceHeaders,
    experienceBullets,
    projectHeaders,
    projectBullets,
    skillCategories,
    languages,
    educations,
    certifications,
    count
  };
}
