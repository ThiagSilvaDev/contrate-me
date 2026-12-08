import type { HistoryTab } from '../../../lib/router.svelte.js';
import {
  applicationPhase,
  applicationStage,
  canBeSubmitted,
  stagePhase,
  type ApplicationSummary,
  type ApplicationTracking,
  type ApplicationTrackingStatus
} from '@contrate-me/shared';
import { getMatchPresentation, STAGE_PRESENTATION, STATUS_PRESENTATION } from '../presentation.js';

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
  avgMatch: number | null;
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

export function getMatchBadgeClass(score: number): string {
  return getMatchPresentation(score).tone.badge;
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
  const scored = items.filter((a) => a.matchScore !== null);
  const avgMatch =
    scored.length > 0
      ? Math.round(scored.reduce((sum, a) => sum + (a.matchScore ?? 0), 0) / scored.length)
      : null;

  return {
    total,
    preparation: count('preparation'),
    tracking: count('tracking'),
    closed: count('closed'),
    attention,
    avgMatch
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
  const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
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
const OUTCOMES = ['rejected', 'no_response', 'withdrawn'] as const;
type Milestone = (typeof MILESTONES)[number];

const MILESTONE_COLUMN = {
  submitted: 'submittedAt',
  responded: 'respondedAt',
  interview: 'interviewAt',
  offer: 'offerAt'
} as const satisfies Record<Milestone, keyof ApplicationTracking>;

export interface StatusMenuOption {
  value: ApplicationTrackingStatus;
  label: string;
  disabled: boolean;
  disabledReason?: string;
}

export interface StatusMenuGroup {
  id: 'progress' | 'close';
  label: string;
  /** The option that matches the current stage, if it belongs to this group. */
  current: ApplicationTrackingStatus | null;
  options: StatusMenuOption[];
}

export interface StatusMenuModel {
  /** Statuses before "ready" follow the résumé flow, so they are not picked by hand. */
  interactive: boolean;
  groups: StatusMenuGroup[];
  /** Back to "ready" (removes the tracking record). Only once it was sent. */
  canReset: boolean;
}

type StatusMenuItem = Pick<ApplicationSummary, 'status' | 'tracking' | 'hasPdf' | 'hasDocx'>;

export function statusMenuModel(item: StatusMenuItem): StatusMenuModel {
  const stage = applicationStage(item);
  const phase = stagePhase(stage);
  const sent = Boolean(item.tracking.submittedAt);
  // A failed generation that still has a file can be sent; the rest of preparation can't.
  const interactive =
    stage === 'ready' || phase !== 'preparation' || (stage === 'failed' && canBeSubmitted(item));

  if (!interactive) return { interactive, groups: [], canReset: false };

  const isMilestone = (value: string): value is Milestone =>
    (MILESTONES as readonly string[]).includes(value);

  return {
    interactive,
    canReset: sent,
    groups: [
      {
        id: 'progress',
        label: phase === 'closed' ? 'Reabrir em' : 'Andamento',
        current: isMilestone(stage) ? stage : null,
        options: MILESTONES.map((value) => ({
          value,
          label: STAGE_PRESENTATION[value].label,
          disabled: false
        }))
      },
      {
        id: 'close',
        label: 'Encerrar',
        current: item.tracking.outcome,
        options: OUTCOMES.map((value) => ({
          value,
          label: STAGE_PRESENTATION[value].label,
          disabled: !sent,
          disabledReason: sent ? undefined : 'Registre o envio antes de encerrar.'
        }))
      }
    ]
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
  if ((OUTCOMES as readonly string[]).includes(target)) return [];

  const kept = target === 'untracked' ? -1 : MILESTONES.indexOf(target as Milestone);
  const lost: string[] = MILESTONES.filter(
    (milestone, index) => index > kept && tracking[MILESTONE_COLUMN[milestone]]
  ).map((milestone) => STAGE_PRESENTATION[milestone].label);

  if (target === 'untracked' && tracking.outcome) {
    lost.push(STAGE_PRESENTATION[tracking.outcome].label);
  }
  return lost;
}
