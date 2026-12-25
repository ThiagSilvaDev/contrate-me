import type { ApplicationStatus, ApplicationSummary } from '../schemas/application.js';
import type { ApplicationTracking } from '../schemas/tracking.js';

/** The tracking of an application nothing was registered about. */
export const EMPTY_TRACKING: ApplicationTracking = {
  submittedAt: null,
  respondedAt: null,
  interviewAt: null,
  offerAt: null,
  interviewDate: null,
  followedUpAt: null,
  remindAt: null,
  outcome: null,
  outcomeAt: null
};

/** Where an application is in its life: being prepared, sent and followed, or finished. */
export type ApplicationPhase = 'preparation' | 'tracking' | 'closed';

type PreparationStage = 'draft' | 'analyzed' | 'reviewing' | 'failed' | 'ready';
const TRACKING_STAGES = ['submitted', 'responded', 'interview', 'offer'] as const;
const CLOSED_STAGES = ['accepted', 'rejected', 'no_response', 'withdrawn'] as const;

export type ApplicationStage =
  | PreparationStage
  | (typeof TRACKING_STAGES)[number]
  | (typeof CLOSED_STAGES)[number];

/**
 * Single reading of the two independent axes: generation `status` while the résumé is
 * being prepared, then tracking milestones once it was sent. Outcomes always win.
 */
export function applicationStage(item: {
  status: ApplicationStatus;
  tracking: ApplicationTracking;
}): ApplicationStage {
  const { tracking } = item;
  if (tracking.outcome) return tracking.outcome;
  if (tracking.offerAt) return 'offer';
  if (tracking.interviewAt) return 'interview';
  if (tracking.respondedAt) return 'responded';
  if (tracking.submittedAt) return 'submitted';
  return item.status === 'generated' ? 'ready' : item.status;
}

export function stagePhase(stage: ApplicationStage): ApplicationPhase {
  if ((CLOSED_STAGES as readonly string[]).includes(stage)) return 'closed';
  if ((TRACKING_STAGES as readonly string[]).includes(stage)) return 'tracking';
  return 'preparation';
}

export function applicationPhase(item: Pick<ApplicationSummary, 'status' | 'tracking'>) {
  return stagePhase(applicationStage(item));
}

/** Whether the résumé exists, which is what allows registering it as sent. */
export function canBeSubmitted(item: {
  status: ApplicationStatus;
  hasPdf: boolean;
  hasDocx?: boolean;
}): boolean {
  return item.status === 'generated' || item.hasPdf || Boolean(item.hasDocx);
}
