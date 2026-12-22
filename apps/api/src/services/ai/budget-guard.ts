import { MICROS_PER_USD } from '@contrate-me/shared';
import type { AppDatabase } from '../../db/client.js';
import { HttpError } from '../../lib/http-error.js';
import { sumCostMicrosInRange } from '../../repositories/ai-usage-repository.js';
import { getMonthlyBudgetUsd, getUserLimitUsd } from '../../repositories/settings-repository.js';

export const BUDGET_EXCEEDED_CODE = 'BUDGET_EXCEEDED';
export const BUDGET_WARNING_RATIO = 0.8;
export const BUDGET_CACHE_TTL_MS = 30_000;

/** Shown when the cap of the whole app was reached. */
export const BUDGET_EXCEEDED_MESSAGE =
  'O orçamento mensal de IA do app foi atingido. Um administrador pode aumentar ou remover o limite.';
/** Shown when the user's own limit was reached. */
export const USER_LIMIT_EXCEEDED_MESSAGE =
  'Você atingiu o seu limite mensal de IA. Um administrador pode aumentar o seu limite.';

export interface BudgetStatus {
  scope: 'user' | 'app';
  ratio: number;
  spentMicros: number;
  limitMicros: number;
  warning: boolean;
}

export interface AiBudgetGuardDeps {
  db: AppDatabase;
  now?: () => Date;
  cacheTtlMs?: number;
  /** Spend of one user, or of everyone when `userId` is null. */
  sumSpend?: typeof sumCostMicrosInRange;
  getBudget?: (db: AppDatabase) => Promise<number | null>;
  getUserLimit?: (db: AppDatabase, userId: string) => Promise<number | null>;
  onWarning?: (status: BudgetStatus) => void;
}

export function utcMonthBounds(now: Date): { monthKey: string; fromIso: string; toIso: string } {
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
 * Soft monthly spend caps checked before each provider request: the user's own limit and
 * the app-wide budget. Both work alike:
 *
 * - Without a cap, `ai_calls` is not queried.
 * - The current UTC calendar month's spend is cached for 30 seconds.
 * - At 80%+, reports a warning status; at 100%+, throws 402 `BUDGET_EXCEEDED`.
 */
export class AiBudgetGuard {
  private readonly now: () => Date;
  private readonly cacheTtlMs: number;
  private readonly sumSpend: typeof sumCostMicrosInRange;
  private readonly getBudget: (db: AppDatabase) => Promise<number | null>;
  private readonly getUserLimit: (db: AppDatabase, userId: string) => Promise<number | null>;
  /** Month spend by user id; the app's total is under `null`. */
  private readonly cached = new Map<
    string | null,
    { monthKey: string; spentMicros: number; fetchedAt: number }
  >();

  constructor(private readonly deps: AiBudgetGuardDeps) {
    this.now = deps.now ?? (() => new Date());
    this.cacheTtlMs = deps.cacheTtlMs ?? BUDGET_CACHE_TTL_MS;
    this.sumSpend = deps.sumSpend ?? sumCostMicrosInRange;
    this.getBudget = deps.getBudget ?? getMonthlyBudgetUsd;
    this.getUserLimit = deps.getUserLimit ?? getUserLimitUsd;
  }

  /** Clears the cached spend totals (e.g. when an admin changes a limit). */
  invalidate(): void {
    this.cached.clear();
  }

  /** Checks both caps for a call made for `userId`. Returns the status closest to its cap. */
  async check(userId: string | undefined): Promise<BudgetStatus | null> {
    // A call nobody answers for would escape every limit.
    if (!userId) throw new Error('AI call without a user');
    const statuses = [
      await this.status('user', userId, await this.getUserLimit(this.deps.db, userId)),
      await this.status('app', null, await this.getBudget(this.deps.db))
    ].filter((status) => status !== null);
    const closest = statuses.sort((a, b) => b.ratio - a.ratio)[0] ?? null;
    if (closest?.warning) this.deps.onWarning?.(closest);
    return closest;
  }

  private async status(
    scope: BudgetStatus['scope'],
    userId: string | null,
    limitUsd: number | null
  ): Promise<BudgetStatus | null> {
    if (limitUsd === null) return null;
    const spentMicros = await this.monthSpend(userId);
    const limitMicros = Math.round(limitUsd * MICROS_PER_USD);
    if (spentMicros >= limitMicros) {
      throw new HttpError(
        402,
        scope === 'user' ? USER_LIMIT_EXCEEDED_MESSAGE : BUDGET_EXCEEDED_MESSAGE,
        { code: BUDGET_EXCEEDED_CODE, retryable: false }
      );
    }
    const ratio = spentMicros / limitMicros;
    return { scope, ratio, spentMicros, limitMicros, warning: ratio >= BUDGET_WARNING_RATIO };
  }

  private async monthSpend(userId: string | null): Promise<number> {
    const current = this.now();
    const { monthKey, fromIso, toIso } = utcMonthBounds(current);
    const cached = this.cached.get(userId);
    if (cached?.monthKey === monthKey && current.getTime() - cached.fetchedAt < this.cacheTtlMs) {
      return cached.spentMicros;
    }
    const spentMicros = await this.sumSpend(this.deps.db, userId, fromIso, toIso);
    this.cached.set(userId, { monthKey, spentMicros, fetchedAt: current.getTime() });
    return spentMicros;
  }
}
