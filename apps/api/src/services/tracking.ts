import {
  canBeSubmitted,
  type ApplicationStatus,
  type ApplicationTracking,
  type ApplicationTrackingStatus
} from '@contrate-me/shared';
import { HttpError } from '../lib/http-error.js';

const TRACKING_MILESTONES = ['submitted', 'responded', 'interview', 'offer'] as const;
const MILESTONE_COLUMNS = {
  submitted: 'submittedAt',
  responded: 'respondedAt',
  interview: 'interviewAt',
  offer: 'offerAt'
} as const;

export const EMPTY_TRACKING: ApplicationTracking = {
  submittedAt: null,
  respondedAt: null,
  interviewAt: null,
  offerAt: null,
  outcome: null,
  outcomeAt: null
};

/** What the tracking state machine needs to know about an application. */
export interface TrackingSubject {
  status: ApplicationStatus;
  hasPdf: boolean;
  hasDocx: boolean;
  tracking: ApplicationTracking;
}

/**
 * The tracking an application gets when the user moves it to `status` at `now`.
 * Pure: it reads only its arguments and throws a 409 for a move that is not allowed.
 */
export function nextTracking(
  subject: TrackingSubject,
  status: ApplicationTrackingStatus,
  now: string
): ApplicationTracking {
  if (status === 'untracked') {
    return { ...EMPTY_TRACKING };
  }

  const current = subject.tracking;
  if (!current.submittedAt && !canBeSubmitted(subject)) {
    throw new HttpError(409, 'Gere o currículo antes de registrar o envio da candidatura.');
  }

  // Outcomes close the application and keep the milestones reached so far.
  if (status === 'rejected' || status === 'no_response' || status === 'withdrawn') {
    if (!current.submittedAt) {
      throw new HttpError(409, 'Registre o envio da candidatura antes de informar um desfecho.');
    }
    return {
      ...current,
      outcome: status,
      outcomeAt: current.outcome === status ? (current.outcomeAt ?? now) : now
    };
  }

  // Moving to a milestone fills the earlier ones, clears the later ones and reopens it.
  const reached = TRACKING_MILESTONES.indexOf(status);
  const next = { ...EMPTY_TRACKING };
  TRACKING_MILESTONES.forEach((milestone, index) => {
    const column = MILESTONE_COLUMNS[milestone];
    next[column] = index <= reached ? (current[column] ?? now) : null;
  });
  return next;
}
