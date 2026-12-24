import {
  MICROS_PER_USD,
  MODEL_INFO,
  REWRITE_REJECTION_REASONS,
  type AiCallRejections,
  type AiModel,
  type AiStep,
  type RewriteRejectionReason
} from '@vitfolio/shared';
import { formatDecimal, formatNumber } from '$lib/format.js';

/** Formats integer micro-dollars as pt-BR USD currency, e.g. "US$ 0,12". */
export function formatMicrosUsd(micros: number): string {
  const safe = Number.isFinite(micros) ? Math.max(0, micros) : 0;
  return `US$ ${formatDecimal(safe / MICROS_PER_USD)}`;
}

/** Formats integer micro-dollars explicitly labelled as an estimate, e.g. "US$ 1,23 (estimativa)". */
export function formatCostEstimate(micros: number): string {
  return `${formatMicrosUsd(micros)} (estimativa)`;
}

/** Formats a call count in pt-BR, e.g. "1 chamada" or "14 chamadas". */
export function formatCallsCount(calls: number): string {
  return `${formatNumber(calls)} ${calls === 1 ? 'chamada' : 'chamadas'}`;
}

/** Formats the per-application cost summary line, e.g. "Custo estimado: US$ 0,12 · 14 chamadas". */
export function formatApplicationCostLine(micros: number, calls: number): string {
  return `Custo estimado: ${formatMicrosUsd(micros)} · ${formatCallsCount(calls)}`;
}

/** Formats an ISO calendar date ("YYYY-MM-DD") as "DD/MM/YYYY" without timezone shifting. */
export function formatIsoCalendarDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/** Calendar-month bounds in YYYY-MM-DD (UTC, matching stored `ai_calls.created_at`). */
export function currentMonthRange(now: Date = new Date()): { from: string; to: string } {
  const year = now.getUTCFullYear();
  const monthIndex = now.getUTCMonth();
  const month = String(monthIndex + 1).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return {
    from: `${year}-${month}-01`,
    to: `${year}-${month}-${String(lastDay).padStart(2, '0')}`
  };
}

/** Friendly label for a model id, falling back to the raw key for unknown/legacy models. */
export function modelDisplayName(key: string): string {
  return MODEL_INFO[key as AiModel]?.label ?? key;
}

const STEP_LABELS: Readonly<Record<AiStep, string>> = {
  importProfile: 'Importação do currículo',
  analyzeJob: 'Análise da vaga',
  assessFit: 'Diagnóstico',
  askEvidenceQuestions: 'Perguntas de evidência',
  polishEvidenceAnswer: 'Polir resposta',
  improveBullets: 'Melhorar tópicos do perfil',
  proposeTailoring: 'Rascunho do currículo',
  chatEdit: 'Edição no chat',
  chatQuestion: 'Pergunta no chat'
};

export function stepDisplayName(step: string): string {
  return STEP_LABELS[step as AiStep] ?? step;
}

const REJECTION_LABELS: Readonly<Record<RewriteRejectionReason, string>> = {
  evidence: 'evidência',
  number: 'número',
  term: 'termo',
  length: 'tamanho'
};

/** Formats guard rejection counts as "2 número, 1 evidência", or "—" when empty. */
export function formatRejections(rejections: AiCallRejections): string {
  const parts = REWRITE_REJECTION_REASONS.flatMap((reason) => {
    const count = rejections[reason];
    return count && count > 0 ? [`${formatNumber(count)} ${REJECTION_LABELS[reason]}`] : [];
  });
  return parts.length ? parts.join(', ') : '—';
}

export type ParsedBudgetInput = { ok: true; value: number | null } | { ok: false; error: string };

/** Parses a pt-BR or dot-decimal USD budget string; empty means no monthly limit (`null`). */
export function parseBudgetInput(raw: string): ParsedBudgetInput {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return { ok: false, error: 'Informe um valor em dólares válido (ex.: 5,00).' };
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, error: 'O valor deve ser maior que zero.' };
  }
  if (value > 10_000) {
    return { ok: false, error: 'O valor máximo é US$ 10.000,00.' };
  }
  return { ok: true, value };
}

/** Formats a stored USD budget for the input field (pt-BR decimal comma), or '' when unset. */
export function formatBudgetInput(budgetUsd: number | null | undefined): string {
  if (budgetUsd == null) return '';
  return formatDecimal(budgetUsd);
}

export type BudgetLevel = 'none' | 'ok' | 'warning' | 'exceeded';

/** Colour of a progress bar at each level. */
export const BUDGET_BAR_CLASS: Readonly<Record<BudgetLevel, string>> = {
  none: '',
  ok: '',
  warning: '[&>div]:bg-warning',
  exceeded: '[&>div]:bg-danger'
};

/** Evaluates spend against the optional monthly budget (80% warning, 100% exceeded). */
export function budgetProgress(
  spentMicros: number,
  budgetUsd: number | null | undefined
): { ratio: number; percent: number; level: BudgetLevel } {
  if (budgetUsd == null || budgetUsd <= 0) {
    return { ratio: 0, percent: 0, level: 'none' };
  }
  const limitMicros = budgetUsd * MICROS_PER_USD;
  const ratio = Math.max(0, spentMicros) / limitMicros;
  const percent = Math.min(100, Math.round(ratio * 100));
  const level: BudgetLevel = ratio >= 1 ? 'exceeded' : ratio >= 0.8 ? 'warning' : 'ok';
  return { ratio, percent, level };
}
