import type { HistoryTab } from '../../../lib/router.svelte.js';
import {
  applicationPhase,
  applicationStage,
  canBeSubmitted,
  type ApplicationSummary,
  type ApplicationTracking,
  type ApplicationTrackingStatus
} from '@vitfolio/shared';
import { STAGE_PRESENTATION, STATUS_PRESENTATION } from '../presentation.js';
import { formatRelative } from '$lib/format.js';

/** One tab per list: three phases plus failures, which sit inside preparation. */
export type ApplicationFilterTab = HistoryTab;

export interface ApplicationStatusMeta {
  label: string;
  cls: string;
  ctaLabel: string;
  accentBorder: string;
  iconBg: string;
}

export interface HistoryStats {
  total: number;
  preparation: number;
  tracking: number;
  closed: number;
  attention: number;
}

/** Failed generations are the only thing in preparation that needs the user's attention. */
export function needsAttention(item: ApplicationSummary): boolean {
  return applicationStage(item) === 'failed';
}

export function getApplicationStatusMeta(
  status: ApplicationSummary['status']
): ApplicationStatusMeta {
  const { label, ctaLabel, tone } = STATUS_PRESENTATION[status] ?? STATUS_PRESENTATION.draft;
  return {
    label,
    ctaLabel,
    cls: tone.badge,
    accentBorder: tone.accentBorder,
    iconBg: tone.iconBg
  };
}

/** The tab shown when none was picked: the first list that has applications. */
export function defaultHistoryTab(
  stats: Pick<HistoryStats, 'preparation' | 'tracking' | 'closed'>
): ApplicationFilterTab {
  return (
    (['preparation', 'tracking', 'closed'] as const).find((tab) => stats[tab] > 0) ?? 'preparation'
  );
}

export function computeHistoryStats(items: readonly ApplicationSummary[]): HistoryStats {
  const total = items.length;
  const count = (phase: ReturnType<typeof applicationPhase>) =>
    items.filter((item) => applicationPhase(item) === phase).length;
  const attention = items.filter(needsAttention).length;

  return {
    total,
    preparation: count('preparation'),
    tracking: count('tracking'),
    closed: count('closed'),
    attention
  };
}

export function filterApplications(
  items: readonly ApplicationSummary[],
  filter: ApplicationFilterTab,
  query: string
): ApplicationSummary[] {
  const q = query.trim().toLowerCase();

  return items.filter((item) => {
    if (filter === 'attention' ? !needsAttention(item) : applicationPhase(item) !== filter) {
      return false;
    }
    if (q) {
      const hay = `${item.jobTitle} ${item.companyName ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 60 * 60],
  ['month', 30 * 24 * 60 * 60],
  ['week', 7 * 24 * 60 * 60],
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60]
];

/** "há 2 dias", "ontem", "agora" — easier to scan in lists than a full timestamp. */
export function formatRelativeTime(iso: string, now: number = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  if (Number.isNaN(seconds)) return '';
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(seconds) >= size) return formatRelative(Math.round(seconds / size), unit);
  }
  return 'agora';
}

export type ApplicationSortKey = 'matchScore' | 'updatedAt' | 'submittedAt';
export type SortDirection = 'asc' | 'desc';

export interface ApplicationSort {
  key: ApplicationSortKey;
  direction: SortDirection;
}

function dateValue(iso: string | null): number | null {
  const time = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(time) ? null : time;
}

/** Returns a sorted copy. Applications without a score or send date always go last. */
export function sortApplications(
  items: readonly ApplicationSummary[],
  sort: ApplicationSort
): ApplicationSummary[] {
  const factor = sort.direction === 'asc' ? 1 : -1;
  const value = (item: ApplicationSummary): number | null => {
    if (sort.key === 'matchScore') return item.matchScore;
    return dateValue(sort.key === 'submittedAt' ? item.tracking.submittedAt : item.updatedAt);
  };

  return [...items].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1;
    return (left - right) * factor;
  });
}

const MILESTONES = ['submitted', 'responded', 'interview', 'offer'] as const;
const OUTCOMES = ['accepted', 'rejected', 'no_response', 'withdrawn'] as const;
type Milestone = (typeof MILESTONES)[number];

const MILESTONE_COLUMN = {
  submitted: 'submittedAt',
  responded: 'respondedAt',
  interview: 'interviewAt',
  offer: 'offerAt'
} as const satisfies Record<Milestone, keyof ApplicationTracking>;

export interface StatusMenuGroup {
  id: 'progress' | 'close';
  label: string;
  /** The option that matches the current stage, if it belongs to this group. */
  current: ApplicationTrackingStatus | null;
  options: { value: ApplicationTrackingStatus; label: string }[];
}

export interface StatusMenuModel {
  groups: StatusMenuGroup[];
  /** Back to preparation, which removes the tracking record. Only once there is one. */
  canReset: boolean;
}

type StatusMenuItem = Pick<ApplicationSummary, 'status' | 'tracking' | 'hasPdf' | 'hasDocx'>;

/**
 * What the user can register from the status. The steps need a résumé to send and the
 * outcomes a submission, except giving up, which gets a job out of the way at any point.
 */
export function statusMenuModel(item: StatusMenuItem): StatusMenuModel {
  const stage = applicationStage(item);
  const { submittedAt, outcome } = item.tracking;
  const option = (value: Milestone | (typeof OUTCOMES)[number]) => ({
    value,
    label: STAGE_PRESENTATION[value].label
  });
  const progress: StatusMenuGroup = {
    id: 'progress',
    label: outcome ? 'Reabrir em' : 'Andamento',
    current: MILESTONES.find((value) => value === stage) ?? null,
    options: MILESTONES.map(option)
  };
  const close: StatusMenuGroup = {
    id: 'close',
    label: 'Encerrar',
    current: outcome,
    options: (submittedAt ? OUTCOMES : (['withdrawn'] as const)).map(option)
  };
  return {
    groups: submittedAt || canBeSubmitted(item) ? [progress, close] : [close],
    canReset: Boolean(submittedAt || outcome)
  };
}

/**
 * Labels of what the server would erase for this change: moving back clears later
 * milestones, and removing the record clears everything, outcome included.
 */
export function trackingChangeLoss(
  tracking: ApplicationTracking,
  target: ApplicationTrackingStatus
): string[] {
  // Giving up before the submission leaves nothing behind it to lose.
  if ((OUTCOMES as readonly string[]).includes(target) || !tracking.submittedAt) return [];

  const kept = target === 'untracked' ? -1 : MILESTONES.indexOf(target as Milestone);
  const lost: string[] = MILESTONES.filter(
    (milestone, index) => index > kept && tracking[MILESTONE_COLUMN[milestone]]
  ).map((milestone) => STAGE_PRESENTATION[milestone].label);

  if (target === 'untracked' && tracking.outcome) {
    lost.push(STAGE_PRESENTATION[tracking.outcome].label);
  }
  return lost;
}
