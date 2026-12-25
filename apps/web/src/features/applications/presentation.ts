/**
 * Single source of truth for how match tiers and application statuses look.
 * Everything that shows a score or a status (cards, banner, analytics) reads
 * from here, so a label or color is changed in one place.
 */
import {
  ApplicationSourceSchema,
  matchTier,
  MATCH_TIER_THRESHOLDS,
  type ApplicationDetail,
  type ApplicationSource,
  type ApplicationStage,
  type ApplicationStatus,
  type MatchTier
} from '@vitfolio/shared';

/** Color families shared by statuses and match tiers. */
const TONES = {
  success: {
    badge: 'bg-success/12 text-success border-success/30',
    iconBg: 'bg-success/12 text-success ring-1 ring-success/25',
    surface: 'bg-success/[0.06] border-success/25',
    accentBorder: 'border-l-success',
    bar: 'bg-success',
    text: 'text-success'
  },
  primary: {
    badge: 'bg-primary/12 text-primary border-primary/30',
    iconBg: 'bg-primary/12 text-primary ring-1 ring-primary/25',
    surface: 'bg-primary/[0.06] border-primary/25',
    accentBorder: 'border-l-primary',
    bar: 'bg-primary',
    text: 'text-primary'
  },
  info: {
    badge: 'bg-info/12 text-info border-info/30',
    iconBg: 'bg-info/12 text-info ring-1 ring-info/25',
    surface: 'bg-info/[0.06] border-info/25',
    accentBorder: 'border-l-info',
    bar: 'bg-info',
    text: 'text-info'
  },
  danger: {
    badge: 'bg-danger/12 text-danger border-danger/30',
    iconBg: 'bg-danger/12 text-danger ring-1 ring-danger/25',
    surface: 'bg-danger/[0.06] border-danger/25',
    accentBorder: 'border-l-danger',
    bar: 'bg-danger',
    text: 'text-danger'
  },
  warning: {
    badge: 'bg-warning/12 text-warning border-warning/30',
    iconBg: 'bg-warning/12 text-warning ring-1 ring-warning/25',
    surface: 'bg-warning/[0.06] border-warning/25',
    accentBorder: 'border-l-warning',
    bar: 'bg-warning',
    text: 'text-warning'
  },
  neutral: {
    badge: 'bg-muted text-muted-foreground border-border',
    iconBg: 'bg-muted text-muted-foreground ring-1 ring-border',
    surface: 'bg-muted/40 border-border',
    accentBorder: 'border-l-border',
    bar: 'bg-muted-foreground/60',
    text: 'text-muted-foreground'
  }
} as const;

export type Tone = (typeof TONES)[keyof typeof TONES];

/* ---------------------------------- match --------------------------------- */

const MATCH_TIER_PRESENTATION: Record<MatchTier, { label: string; tone: Tone; range: string }> = {
  high: {
    label: 'Alta aderência',
    tone: TONES.success,
    range: `${MATCH_TIER_THRESHOLDS.high}% – 100%`
  },
  good: {
    label: 'Boa aderência',
    tone: TONES.primary,
    range: `${MATCH_TIER_THRESHOLDS.good}% – ${MATCH_TIER_THRESHOLDS.high - 1}%`
  },
  partial: {
    label: 'Aderência parcial',
    tone: TONES.warning,
    range: `0% – ${MATCH_TIER_THRESHOLDS.good - 1}%`
  }
};

export function getMatchTierPresentation(tier: MatchTier) {
  return MATCH_TIER_PRESENTATION[tier];
}

export function getMatchPresentation(score: number) {
  return getMatchTierPresentation(matchTier(score));
}

/* --------------------------------- status --------------------------------- */

export interface ApplicationStatusPresentation {
  label: string;
  ctaLabel: string;
  tone: Tone;
}

export const STATUS_PRESENTATION: Record<ApplicationStatus, ApplicationStatusPresentation> = {
  generated: { label: 'Pronta para enviar', ctaLabel: 'Abrir', tone: TONES.success },
  reviewing: { label: 'Em revisão', ctaLabel: 'Continuar revisão', tone: TONES.primary },
  analyzed: { label: 'Analisada', ctaLabel: 'Ver diagnóstico', tone: TONES.info },
  failed: { label: 'Falha na geração', ctaLabel: 'Revisar currículo', tone: TONES.danger },
  draft: { label: 'Rascunho', ctaLabel: 'Continuar', tone: TONES.neutral }
};

/** One entry per stage of the lifecycle: preparation, tracking after sending, and outcomes. */
export const STAGE_PRESENTATION: Record<ApplicationStage, ApplicationStatusPresentation> = {
  draft: STATUS_PRESENTATION.draft,
  analyzed: STATUS_PRESENTATION.analyzed,
  reviewing: STATUS_PRESENTATION.reviewing,
  failed: STATUS_PRESENTATION.failed,
  ready: STATUS_PRESENTATION.generated,
  submitted: { label: 'Enviada', ctaLabel: 'Abrir', tone: TONES.info },
  responded: { label: 'Resposta recebida', ctaLabel: 'Abrir', tone: TONES.primary },
  interview: { label: 'Entrevista', ctaLabel: 'Abrir', tone: TONES.success },
  offer: { label: 'Oferta', ctaLabel: 'Abrir', tone: TONES.success },
  accepted: { label: 'Oferta aceita', ctaLabel: 'Abrir', tone: TONES.success },
  rejected: { label: 'Recusada', ctaLabel: 'Abrir', tone: TONES.danger },
  no_response: { label: 'Sem retorno', ctaLabel: 'Abrir', tone: TONES.neutral },
  withdrawn: { label: 'Desistiu', ctaLabel: 'Abrir', tone: TONES.neutral }
};

export const NEUTRAL_TONE = TONES.neutral;

/* --------------------------------- source --------------------------------- */

const SOURCE_LABELS: Record<ApplicationSource, string> = {
  linkedin: 'LinkedIn',
  gupy: 'Gupy',
  indeed: 'Indeed',
  infojobs: 'InfoJobs',
  catho: 'Catho',
  company_site: 'Site da empresa',
  referral: 'Indicação',
  recruiter: 'Recrutador',
  other: 'Outro'
};

/** The value menus use for "not informed", because theirs cannot be null. */
export const NO_SOURCE = 'none';

export const SOURCE_OPTIONS = [
  ...ApplicationSourceSchema.options.map((value) => ({ value, label: SOURCE_LABELS[value] })),
  { value: NO_SOURCE, label: 'Não informar' }
];

export function sourceLabel(source: ApplicationSource | null): string {
  return source ? SOURCE_LABELS[source] : 'Sem origem informada';
}

/** The source behind a menu value; `NO_SOURCE` clears it. */
export function sourceFromValue(value: string): ApplicationSource | null {
  return ApplicationSourceSchema.safeParse(value).data ?? null;
}

/* ------------------------------- AI skills -------------------------------- */

/** "Skills de IA usadas: A, B" for the review; null when none (or an old application). */
export function appliedInstructionSkillsLabel(
  application: Pick<ApplicationDetail, 'appliedInstructionSkills'>
): string | null {
  const names = (application.appliedInstructionSkills ?? [])
    .map((skill) => skill.name.trim())
    .filter(Boolean);
  return names.length ? `Skills de IA usadas: ${names.join(', ')}` : null;
}
