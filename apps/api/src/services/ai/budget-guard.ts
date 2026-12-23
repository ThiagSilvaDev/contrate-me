import { MICROS_PER_USD } from '@contrate-me/shared';
import type { AppDatabase } from '../../db/client.js';
import { HttpError } from '../../lib/http-error.js';
import { KeyedLimiter } from '../../lib/keyed-limiter.js';
import { sumCostMicrosInRange } from '../../repositories/ai-usage-repository.js';
import { getMonthlyBudgetUsd, getUserLimitUsd } from '../../repositories/settings-repository.js';

export const BUDGET_EXCEEDED_CODE = 'BUDGET_EXCEEDED';
export const BUDGET_WARNING_RATIO = 0.8;

/** AI steps one person may have running; more wait in line. */
export const MAX_PARALLEL_STEPS = 3;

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
  /** Waits for the cost of finished calls to be stored, so the check counts them. */
  settleSpend?: () => Promise<void>;
  /** Spend of one user, or of everyone when `userId` is null. */
  sumSpend?: typeof sumCostMicrosInRange;
  onWarning?: (status: BudgetStatus) => void;
}

export function utcMonthBounds(now: Date): { fromIso: string; toIso: string } {
  const year = now.getUTCFullYear();
  const monthIndex = now.getUTCMonth();
  const month = String(monthIndex + 1).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return {
    fromIso: `${year}-${month}-01T00:00:00.000Z`,
    toIso: `${year}-${month}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`
  };
}

/**
 * Monthly spend caps checked before each provider request: the user's own limit and the
 * app-wide budget, over the current UTC calendar month. At 80%+, reports a warning
 * status; at 100%+, throws 402 `BUDGET_EXCEEDED`.
 *
 * What a request costs is known only when it ends, so requests started together would all
 * pass the check. `runStep` keeps that to `MAX_PARALLEL_STEPS` per person, which is how far
 * someone can go over a cap.
 */
export class AiBudgetGuard {
  private readonly steps = new KeyedLimiter(MAX_PARALLEL_STEPS);
  private readonly now: () => Date;
  private readonly sumSpend: typeof sumCostMicrosInRange;

  constructor(private readonly deps: AiBudgetGuardDeps) {
    this.now = deps.now ?? (() => new Date());
    this.sumSpend = deps.sumSpend ?? sumCostMicrosInRange;
  }

  /** Runs one AI step for `userId` when they have a place free; `signal` leaves the line. */
  async runStep<T>(
    userId: string | undefined,
    step: () => Promise<T>,
    signal?: AbortSignal
  ): Promise<T> {
    return await this.steps.run(requireUser(userId), step, signal);
  }

  /** Checks both caps for a call made for `userId`. Returns the status closest to its cap. */
  async check(userId: string | undefined): Promise<BudgetStatus | null> {
    const { db, settleSpend, onWarning } = this.deps;
    const user = requireUser(userId);
    await settleSpend?.();
    const statuses = [
      await this.status('user', user, await getUserLimitUsd(db, user)),
      await this.status('app', null, await getMonthlyBudgetUsd(db))
    ].filter((status) => status !== null);
    const closest = statuses.sort((a, b) => b.ratio - a.ratio)[0] ?? null;
    if (closest?.warning) onWarning?.(closest);
    return closest;
  }

  private async status(
    scope: BudgetStatus['scope'],
    userId: string | null,
    limitUsd: number | null
  ): Promise<BudgetStatus | null> {
    if (limitUsd === null) return null;
    const { fromIso, toIso } = utcMonthBounds(this.now());
    const spentMicros = await this.sumSpend(this.deps.db, userId, fromIso, toIso);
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
}

/** A call nobody answers for would escape every limit. */
function requireUser(userId: string | undefined): string {
  if (!userId) throw new Error('AI call without a user');
  return userId;
}
