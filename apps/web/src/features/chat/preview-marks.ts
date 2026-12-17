import {
  planHeadline,
  recordLabel,
  resolveProposalText,
  type ChatReference,
  type FullProfile,
  type TailoringPlan
} from '@contrate-me/shared';

/**
 * A résumé item the preview lets the user point at: clicking it opens the
 * actions next to it (ask for a change, ask about it, quick text edit).
 */
export interface PreviewItem extends ChatReference {
  /** Changed by the latest plan change, so the preview flashes it. */
  changed: boolean;
  /** Headline, summary and bullets accept a quick manual text edit. */
  editable: boolean;
  /** Everything but the headline, which is always printed. */
  hideable: boolean;
  /** Bullets only: where it can still go among the visible ones of its record. */
  canMove?: { up: boolean; down: boolean };
}

export interface PreviewMarks {
  headline: PreviewItem | null;
  summary: PreviewItem | null;
  /** Per record, one entry per bullet the preview shows, in the same order. */
  experienceBullets: Map<string, PreviewItem[]>;
  projectBullets: Map<string, PreviewItem[]>;
  skillCategories: Map<string, PreviewItem>;
}

function shortLabel(text: string, max = 60): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/**
 * Maps the plan onto what the preview renders. Bullets follow the same filter as
 * `buildResumeDataFromPlan` (included and non-empty), so index i of a record's
 * list is the i-th bullet on the page.
 */
export function buildPreviewMarks(
  profile: FullProfile,
  plan: TailoringPlan,
  changed: ReadonlySet<string> = new Set()
): PreviewMarks {
  const item = (itemId: string, label: string, text: string, editable = true): PreviewItem => ({
    itemId,
    label,
    text,
    changed: changed.has(itemId),
    editable,
    hideable: itemId !== 'headline'
  });
  const bullets = (
    records: (TailoringPlan['experiences'][number] | TailoringPlan['projects'][number])[]
  ) =>
    new Map(
      records
        .filter(({ included }) => included)
        .map((record) => {
          const recordName = recordLabel(record);
          const shown = record.bullets
            .map((bullet) => ({ bullet, text: resolveProposalText(bullet) }))
            .filter(({ bullet, text }) => bullet.included && Boolean(text));
          return [
            record.id,
            shown.map(({ bullet, text }, index) => ({
              ...item(bullet.id, `${recordName}: ${shortLabel(text, 40)}`, text),
              canMove: { up: index > 0, down: index < shown.length - 1 }
            }))
          ] as const;
        })
    );

  const headline = planHeadline(plan, profile.basics);
  const headlineText = resolveProposalText(headline);
  const summaryText = plan.summary.included ? resolveProposalText(plan.summary) : '';
  return {
    headline: headlineText ? item('headline', 'Título', headlineText) : null,
    summary: summaryText ? item('summary', 'Resumo', summaryText) : null,
    experienceBullets: bullets(plan.experiences),
    projectBullets: bullets(plan.projects),
    skillCategories: new Map(
      plan.skillCategories
        .filter(({ included }) => included)
        .map((category) => [
          category.id,
          item(
            category.id,
            `Habilidades: ${category.name}`,
            (category.finalSkills ?? category.proposedSkills).join(', '),
            false
          )
        ])
    )
  };
}
