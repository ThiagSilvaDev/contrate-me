import { MICROS_PER_USD } from '@contrate-me/shared';
import type { AppDatabase } from '../../db/client.js';
import { HttpError } from '../../lib/http-error.js';
import { sumCostMicrosInRange } from '../../repositories/ai-usage-repository.js';
import { getMonthlyBudgetUsd } from '../../repositories/settings-repository.js';

export const BUDGET_EXCEEDED_CODE = 'BUDGET_EXCEEDED';
export const BUDGET_WARNING_RATIO = 0.8;
export const BUDGET_CACHE_TTL_MS = 30_000;

export const BUDGET_EXCEEDED_MESSAGE =
  'O orçamento mensal de IA foi atingido. Aumente ou remova o limite em Configurações para continuar.';

export interface BudgetStatus {
  ratio: number;
  spentMicros: number;
  limitMicros: number;
  warning: boolean;
}

export interface AiBudgetGuardDeps {
  db: AppDatabase;
  now?: () => Date;
  cacheTtlMs?: number;
  sumSpend?: (db: AppDatabase, fromIso: string, toIso: string) => Promise<number>;
  getBudget?: (db: AppDatabase) => Promise<number | null>;
  onWarning?: (status: BudgetStatus) => void;
}

function utcMonthBounds(now: Date): { monthKey: string; fromIso: string; toIso: string } {
  const year = now.getUTCFullYear();
  const monthIndex = now.getUTCMonth();
  const month = String(monthIndex + 1).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return {
    monthKey: `${year}-${month}`,
    fromIso: `${year}-${month}-01T00:00:00.000Z`,
    toIso: `${year}-${month}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`
  };
}

/**
 * Soft monthly spend cap checked before each provider request.
 *
 * - When no monthly budget is configured, never queries `ai_calls`.
 * - Caches the current UTC calendar month's spend for 30 seconds.
 * - At 80%+, reports a warning status; at 100%+, throws 402 `BUDGET_EXCEEDED`.
 */
export class AiBudgetGuard {
  private readonly now: () => Date;
  private readonly cacheTtlMs: number;
  private readonly sumSpend: (db: AppDatabase, fromIso: string, toIso: string) => Promise<number>;
  private readonly getBudget: (db: AppDatabase) => Promise<number | null>;
  private cached: { monthKey: string; spentMicros: number; fetchedAt: number } | null = null;

  constructor(private readonly deps: AiBudgetGuardDeps) {
    this.now = deps.now ?? (() => new Date());
    this.cacheTtlMs = deps.cacheTtlMs ?? BUDGET_CACHE_TTL_MS;
    this.sumSpend = deps.sumSpend ?? sumCostMicrosInRange;
    this.getBudget = deps.getBudget ?? getMonthlyBudgetUsd;
  }

  /** Clears the cached monthly spend total (e.g. when the user updates the budget in Settings). */
  invalidate(): void {
    this.cached = null;
  }

  async check(): Promise<BudgetStatus | null> {
    const budgetUsd = await this.getBudget(this.deps.db);
    if (budgetUsd === null) return null;

    const current = this.now();
    const nowMs = current.getTime();
    const { monthKey, fromIso, toIso } = utcMonthBounds(current);

    let spentMicros: number;
    if (
      this.cached &&
      this.cached.monthKey === monthKey &&
      nowMs - this.cached.fetchedAt < this.cacheTtlMs
    ) {
      spentMicros = this.cached.spentMicros;
    } else {
      spentMicros = await this.sumSpend(this.deps.db, fromIso, toIso);
      this.cached = { monthKey, spentMicros, fetchedAt: nowMs };
    }

    const limitMicros = Math.round(budgetUsd * MICROS_PER_USD);
    const ratio = limitMicros > 0 ? spentMicros / limitMicros : 1;
    if (spentMicros >= limitMicros) {
      throw new HttpError(402, BUDGET_EXCEEDED_MESSAGE, {
        code: BUDGET_EXCEEDED_CODE,
        retryable: false
      });
    }

    const status: BudgetStatus = {
      ratio,
      spentMicros,
      limitMicros,
      warning: ratio >= BUDGET_WARNING_RATIO
    };
    if (status.warning) {
      this.deps.onWarning?.(status);
    }
    return status;
  }
}
