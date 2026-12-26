import {
  canBeSubmitted,
  EMPTY_TRACKING,
  type ApplicationStatus,
  type ApplicationTracking,
  type ApplicationTrackingInput
} from '@vitfolio/shared';
import { HttpError } from '../lib/http-error.js';

const TRACKING_MILESTONES = ['submitted', 'responded', 'interview', 'offer'] as const;
const MILESTONE_COLUMNS = {
  submitted: 'submittedAt',
  responded: 'respondedAt',
  interview: 'interviewAt',
  offer: 'offerAt'
} as const;
type Milestone = (typeof TRACKING_MILESTONES)[number];

/** What the tracking state machine needs to know about an application. */
export interface TrackingSubject {
  status: ApplicationStatus;
  hasPdf: boolean;
  hasDocx: boolean;
  tracking: ApplicationTracking;
}

/** Moves to a milestone: fills the earlier ones, clears the later ones and reopens it. */
function reach(current: ApplicationTracking, milestone: Milestone, now: string) {
  const reached = TRACKING_MILESTONES.indexOf(milestone);
  const next = { ...EMPTY_TRACKING, followedUpAt: current.followedUpAt };
  TRACKING_MILESTONES.forEach((step, index) => {
    const column = MILESTONE_COLUMNS[step];
    next[column] = index <= reached ? (current[column] ?? now) : null;
  });
  next.interviewDate = next.interviewAt && current.interviewDate;
  return next;
}

/**
 * The tracking an application gets when the user registers something about it at `now`.
 * Pure: it reads only its arguments and throws a 409 for what is not allowed.
 */
export function nextTracking(
  subject: TrackingSubject,
  input: ApplicationTrackingInput,
  now: string
): ApplicationTracking {
  const current = subject.tracking;
  const requireSubmission = (message: string) => {
    if (!current.submittedAt) throw new HttpError(409, message);
  };

  if (!('status' in input)) {
    requireSubmission('Registre o envio da candidatura antes de acompanhar a resposta.');
    return 'followedUp' in input
      ? { ...current, followedUpAt: now, remindAt: null }
      : { ...current, remindAt: input.remindAt };
  }

  const { status, interviewDate = null } = input;
  if (status === 'untracked') return { ...EMPTY_TRACKING };

  const outcomeAt = current.outcome === status ? (current.outcomeAt ?? now) : now;
  // Giving up needs nothing: the user may do it before the résumé exists.
  if (status === 'withdrawn') {
    return { ...current, remindAt: null, outcome: status, outcomeAt };
  }
  if (!current.submittedAt && !canBeSubmitted(subject)) {
    throw new HttpError(409, 'Gere o currículo antes de registrar o envio da candidatura.');
  }

  // Outcomes close the application and keep the milestones reached so far.
  if (status === 'rejected' || status === 'no_response' || status === 'accepted') {
    requireSubmission('Registre o envio da candidatura antes de informar um desfecho.');
    // Only who got an offer can take it.
    const reached = status === 'accepted' ? reach(current, 'offer', now) : current;
    return { ...reached, remindAt: null, outcome: status, outcomeAt };
  }

  const next = reach(current, status, now);
  return status === 'interview' ? { ...next, interviewDate } : next;
}
