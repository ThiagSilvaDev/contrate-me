import type { ApplicationDetail } from '@contrate-me/shared';

type WorkspaceApplication = Pick<
  ApplicationDetail,
  'hasDocx' | 'hasPdf' | 'docxMatchesPlan' | 'pdfMatchesPlan' | 'tailoringPlan'
>;

export function workspaceState(
  application: WorkspaceApplication | null,
  options: { reviewDirty: boolean; outputOpened: boolean; busy: boolean }
) {
  const hasPlan = Boolean(application?.tailoringPlan);
  const hasOutput = Boolean(application?.hasDocx || application?.hasPdf);
  const matches = application?.hasDocx ? application.docxMatchesPlan : application?.pdfMatchesPlan;
  const reviewCurrent = matches === true && !options.reviewDirty;
  const warning = options.reviewDirty
    ? 'review-draft'
    : hasOutput && matches === false
      ? 'review-stale'
      : hasOutput && matches == null
        ? 'unknown'
        : null;
  return {
    warning,
    busy: options.busy,
    canOpenReview: hasPlan,
    canOpenOutput: options.outputOpened || hasOutput,
    canRegenerate: hasPlan && !options.busy && !options.reviewDirty,
    reviewCurrent,
    outputCurrent: hasOutput && reviewCurrent
  } as const;
}

export type OutputWarning = ReturnType<typeof workspaceState>['warning'];
